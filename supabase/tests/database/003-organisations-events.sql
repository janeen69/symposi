-- Isolation and rule tests for organisations and events
-- (specs/tenancy/organisations-and-events/spec.md) and the RLS helper functions.
begin;
select plan(53);
select tests.build_fixture();

-- ---------------------------------------------------------------- helper functions
select tests.as_user('owner_a', 'aal2');
select ok(private.is_organiser(tests.event_id('a1')), 'is_organiser: owner at AAL2');
select ok(private.is_organiser(tests.event_id('a1'), 'organiser_owner'), 'is_organiser: owner meets owner minimum');
select ok(not private.is_organiser(tests.event_id('a2')), 'is_organiser: false for another event of the same organisation');
select ok(not private.is_organiser(tests.event_id('b1')), 'is_organiser: false for another organisation');
select throws_ok($$select private.is_organiser(tests.event_id('a1'), 'organiser_boss')$$, 'P0001', null,
  'is_organiser: unknown minimum role raises rather than defaulting');

select tests.as_user('owner_a', 'aal1');
select ok(not private.is_organiser(tests.event_id('a1')), 'is_organiser: false at AAL1');

select tests.as_user('editor_a', 'aal2');
select ok(private.is_organiser(tests.event_id('a1'), 'organiser_editor'), 'is_organiser: editor meets editor minimum');
select ok(not private.is_organiser(tests.event_id('a1'), 'organiser_owner'), 'is_organiser: editor fails owner minimum');

select tests.as_user('viewer_a', 'aal2');
select ok(not private.is_organiser(tests.event_id('a1'), 'organiser_editor'), 'is_organiser: viewer fails editor minimum');

select tests.as_user('attendee_a');
select ok(private.is_event_member(tests.event_id('a1')), 'is_event_member: attendee');
select ok(not private.is_organiser(tests.event_id('a1')), 'is_organiser: attendee is not an organiser');
select ok(private.is_org_member(tests.org_id('a')), 'is_org_member: attendee of an organisation event');
select ok(not private.is_org_member(tests.org_id('b')), 'is_org_member: false for another organisation');

select tests.as_user('owner_a', 'aal2');
select ok(not private.is_event_member(tests.event_id('a1')), 'is_event_member: organiser-only membership does not count');

-- ------------------------------------------------------------------- organisations
select tests.as_user('owner_a', 'aal2');
select throws_ok($$insert into public.organisations (slug, name) values ('x', 'X')$$, '42501', null,
  'organiser cannot create an organisation');
select is(tests.rows_affected($$update public.organisations set name = 'Renamed'$$), 0,
  'organiser cannot rename an organisation');
select is(tests.rows_affected($$delete from public.organisations$$), 0,
  'organiser cannot delete an organisation');

select tests.as_user('attendee_a');
select throws_ok($$insert into public.organisations (slug, name) values ('x', 'X')$$, '42501', null,
  'attendee cannot create an organisation');

select tests.as_postgres();
select throws_ok($$insert into public.organisations (slug, name) values ('org-a', 'Dup')$$, '23505', null,
  'duplicate organisation slug is rejected');

select tests.as_user('attendee_a');
select is((select count(*)::int from public.organisations where id = tests.org_id('a')), 1, 'member sees their organisation');
select is((select count(*)::int from public.organisations where id = tests.org_id('b')), 0, 'member does not see another organisation');
select tests.as_user('outsider');
select is((select count(*)::int from public.organisations), 0, 'user with no membership sees no organisations');
select tests.as_anon();
select is((select count(*)::int from public.organisations), 0, 'anonymous sees no organisations');

-- ------------------------------------------------------------------------- events
select tests.as_user('owner_a', 'aal2');
select throws_ok($$insert into public.events (organisation_id, slug, name, start_date, end_date, timezone)
  values (tests.org_id('a'), 'new', 'New', '2027-01-01', '2027-01-02', 'UTC')$$, '42501', null,
  'organiser cannot create an event');
select is(tests.rows_affected($$delete from public.events$$), 0, 'organiser cannot delete events');

select tests.as_postgres();
select throws_ok($$insert into public.events (organisation_id, slug, name, start_date, end_date, timezone)
  values (tests.org_id('a'), 'tz', 'TZ', '2027-01-01', '2027-01-02', 'Mars/Olympus')$$, '23514', null,
  'invalid timezone is rejected');
select throws_ok($$insert into public.events (organisation_id, slug, name, start_date, end_date, timezone)
  values (tests.org_id('a'), 'dt', 'DT', '2027-01-03', '2027-01-02', 'UTC')$$, '23514', null,
  'end before start is rejected');
select throws_ok($$insert into public.events (organisation_id, slug, name, status, start_date, end_date, timezone)
  values (tests.org_id('a'), 'st', 'ST', 'ended', '2027-01-01', '2027-01-02', 'UTC')$$, '23514', null,
  'unknown status is rejected');
insert into public.events (id, organisation_id, slug, name, start_date, end_date, timezone)
  values ('00000000-0000-0000-0000-00000000aa09', tests.org_id('a'), 'dflt', 'Default status', '2027-01-01', '2027-01-02', 'UTC');
select is((select status from public.events where slug = 'dflt'), 'draft', 'status defaults to draft');

-- visibility by status
update public.events set status = 'draft' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 0, 'attendee cannot see a draft event');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'organiser sees their draft event');

select tests.as_postgres();
update public.events set status = 'published' where id = tests.event_id('a1');
select tests.as_user('speaker_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'speaker sees a published event');

select tests.as_postgres();
update public.events set status = 'archived' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 0, 'attendee cannot see an archived event');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'organiser still sees an archived event');

select tests.as_postgres();
update public.events set status = 'live' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'attendee sees a live event they belong to');
select is((select count(*)::int from public.events where id = tests.event_id('b1')), 0, 'attendee cannot see another organisation''s event');
select is((select count(*)::int from public.events where id = tests.event_id('a2')), 0, 'attendee cannot see a sibling event they do not belong to');
select tests.as_user('outsider');
select is((select count(*)::int from public.events), 0, 'user with no membership sees no events');
select tests.as_anon();
select is((select count(*)::int from public.events), 0, 'anonymous sees no events');

-- organiser writes
select tests.as_user('editor_a', 'aal2');
select lives_ok($$update public.events set logo_path = 'branding/a1/logo.png', primary_colour = '#112233' where id = tests.event_id('a1')$$,
  'editor can update branding');
select tests.as_postgres();
select is((select logo_path from public.events where id = tests.event_id('a1')), 'branding/a1/logo.png', 'branding update was applied');

select tests.as_user('editor_a', 'aal2');
select throws_ok($$update public.events set status = 'archived' where id = tests.event_id('a1')$$, '42501', null,
  'editor cannot change status');
select throws_ok($$update public.events set organisation_id = tests.org_id('b') where id = tests.event_id('a1')$$, '42501', null,
  'editor cannot move an event to another organisation');
select throws_ok($$update public.events set primary_colour = 'red' where id = tests.event_id('a1')$$, '23514', null,
  'invalid colour is rejected');
select throws_ok($$update public.events set logo_path = 'data:image/png;base64,AAAA' where id = tests.event_id('a1')$$, '23514', null,
  'inline image data is rejected as a logo');

select tests.as_user('owner_a', 'aal2');
select lives_ok($$update public.events set status = 'archived' where id = tests.event_id('a1')$$, 'owner can change status');

select tests.as_postgres();
update public.events set status = 'live' where id = tests.event_id('a1');
select tests.as_user('viewer_a', 'aal2');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'viewer cannot update');
select tests.as_user('editor_a', 'aal1');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'editor at AAL1 cannot update');
select tests.as_user('owner_a2', 'aal2');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'organiser of a sibling event cannot update');
select tests.as_user('owner_b', 'aal2');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'organiser of another organisation cannot update');
select tests.as_user('attendee_a');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'attendee cannot update');
select tests.as_user('sponsor_lead_a');
select is(tests.rows_affected($$update public.events set name = 'Hacked' where id = tests.event_id('a1')$$), 0,
  'sponsor staff cannot update');

-- tenant scoping across organisations
select tests.as_postgres();
select throws_ok($$insert into public.event_memberships (organisation_id, event_id, user_id, roles)
  values (tests.org_id('b'), tests.event_id('a1'), tests.user_id('outsider'), array['attendee'])$$, '23503', null,
  'a row cannot reference an event of a different organisation');

select * from finish();
rollback;
