-- specs/content/event-labels/spec.md
begin;
select plan(61);
select tests.build_fixture();

-- Helper: an override row for event a1 (organisation a) inserted as the postgres role.
create function pg_temp.seed(p_event text, p_org text, p_key text, p_value text) returns void
language sql as $$
  insert into public.event_labels (organisation_id, event_id, key, value)
  values (tests.org_id(p_org), tests.event_id(p_event), p_key, p_value)
$$;

-- ----------------------------------------------------------- one override per event and key
select lives_ok($$select pg_temp.seed('a1', 'a', 'home.title', 'Welcome to the summit')$$, 'an override can be stored');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home.title', 'Again')$$, '23505', null, 'a second override for the same event and key is rejected');
select lives_ok($$select pg_temp.seed('a2', 'a', 'home.title', 'Another event, same key')$$, 'the same key can be overridden in a different event');

select throws_ok($$select pg_temp.seed('a1', 'a', 'Home Title', 'x')$$, '23514', null, 'a key with a space and capitals is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home', 'x')$$, '23514', null, 'a key with no group is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home..title', 'x')$$, '23514', null, 'a key with an empty segment is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home.Title', 'x')$$, '23514', null, 'a key with a capital letter is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home.title.', 'x')$$, '23514', null, 'a key with a trailing dot is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', repeat('a', 60) || '.' || repeat('b', 60), 'x')$$, '23514', null, 'a key over 100 characters is rejected');
select lives_ok($$select pg_temp.seed('a1', 'a', repeat('a', 49) || '.' || repeat('b', 50), 'x')$$, 'a key of exactly 100 characters is accepted');

select throws_ok($$select pg_temp.seed('a1', 'a', 'home.blank', '')$$, '23514', null, 'an empty value is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home.blank', E'  \n ')$$, '23514', null, 'a whitespace-only value is rejected');
select throws_ok($$select pg_temp.seed('a1', 'a', 'home.long', repeat('x', 2001))$$, '23514', null, 'a value over 2000 characters is rejected');
select lives_ok($$select pg_temp.seed('a1', 'a', 'home.long', repeat('x', 2000))$$, 'a value of exactly 2000 characters is accepted');
select throws_ok($$select pg_temp.seed('a1', 'b', 'home.crossorg', 'x')$$, '23503', null, 'an override cannot reference an event of another organisation');

-- -------------------------------------------------------------- who may write overrides
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'agenda.title', 'Programme')$$,
  'an organiser editor with AAL2 saves an override');
select is(tests.rows_affected($$update public.event_labels set value = 'Schedule' where key = 'agenda.title' and event_id = tests.event_id('a1')$$), 1,
  'an organiser editor changes an override');
select tests.as_user('owner_a', 'aal2');
select lives_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'agenda.empty', 'Nothing yet')$$,
  'an organiser owner with AAL2 saves an override');
select is(tests.rows_affected($$delete from public.event_labels where key = 'agenda.empty' and event_id = tests.event_id('a1')$$), 1, 'an owner resets an override by deleting it');

select tests.as_user('viewer_a', 'aal2');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'a viewer cannot insert');
select is(tests.rows_affected($$update public.event_labels set value = 'v' where event_id = tests.event_id('a1')$$), 0, 'a viewer cannot update');
select is(tests.rows_affected($$delete from public.event_labels where event_id = tests.event_id('a1')$$), 0, 'a viewer cannot delete');

select tests.as_user('attendee_a');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'an attendee cannot insert');
select is(tests.rows_affected($$update public.event_labels set value = 'v' where event_id = tests.event_id('a1')$$), 0, 'an attendee cannot update');
select is(tests.rows_affected($$delete from public.event_labels where event_id = tests.event_id('a1')$$), 0, 'an attendee cannot delete');
select tests.as_user('speaker_a');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'a speaker cannot insert');
select tests.as_user('sponsor_lead_a');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'sponsor staff cannot insert');

select tests.as_user('editor_a', 'aal1');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'an editor at AAL1 cannot insert');
select is(tests.rows_affected($$update public.event_labels set value = 'v' where event_id = tests.event_id('a1')$$), 0, 'an editor at AAL1 cannot update');
select is(tests.rows_affected($$delete from public.event_labels where event_id = tests.event_id('a1')$$), 0, 'an editor at AAL1 cannot delete');

select tests.as_user('owner_a2', 'aal2');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'an organiser of a sibling event cannot insert');
select is(tests.rows_affected($$update public.event_labels set value = 'v' where event_id = tests.event_id('a1')$$), 0, 'an organiser of a sibling event cannot update');
select is(tests.rows_affected($$delete from public.event_labels where event_id = tests.event_id('a1')$$), 0, 'an organiser of a sibling event cannot delete');

select tests.as_user('owner_b', 'aal2');
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'an organiser of another organisation cannot insert');
select is(tests.rows_affected($$update public.event_labels set value = 'v' where event_id = tests.event_id('a1')$$), 0, 'an organiser of another organisation cannot update');
select is(tests.rows_affected($$delete from public.event_labels where event_id = tests.event_id('a1')$$), 0, 'an organiser of another organisation cannot delete');

select tests.as_anon();
select throws_ok($$insert into public.event_labels (organisation_id, event_id, key, value) values (tests.org_id('a'), tests.event_id('a1'), 'x.y', 'v')$$, '42501', null, 'anonymous cannot insert');

-- ------------------------------------------------------------ who may read overrides
select tests.as_postgres();
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'setup: event a1 now has four overrides');

select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'an attendee of a live event reads all its overrides in one query');
select tests.as_user('speaker_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'a speaker reads them too');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a2')), 0, 'an attendee cannot read a sibling event''s overrides');
select tests.as_user('attendee_b');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'a user of another organisation cannot read them');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'an organiser of another organisation cannot read them');
select tests.as_user('outsider');
select is((select count(*)::int from public.event_labels), 0, 'a user with no membership reads nothing');
select tests.as_anon();
select is((select count(*)::int from public.event_labels), 0, 'anonymous reads nothing');
select tests.as_user('owner_a', 'aal1');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'an organiser at AAL1 reads nothing');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'an organiser at AAL2 reads them');

select tests.as_postgres();
update public.events set status = 'draft' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'overrides of a draft event are hidden from attendees');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'but organisers still read a draft event''s overrides');
select tests.as_postgres();
update public.events set status = 'archived' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'overrides of an archived event are hidden from attendees');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 4, 'and still visible to organisers');

select tests.as_postgres();
update public.events set status = 'live' where id = tests.event_id('a1');
delete from public.event_memberships where user_id = tests.user_id('attendee_a');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a1')), 0, 'removing the membership removes access to overrides at once');

-- ---------------------------------------------- recorded editor and immutable columns
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.event_labels (organisation_id, event_id, key, value, updated_by)
  values (tests.org_id('a'), tests.event_id('a1'), 'speakers.title', 'Our speakers', tests.user_id('owner_a'))$$, 'an editor saves a label naming someone else as the editor');
select tests.as_postgres();
select is((select updated_by from public.event_labels where key = 'speakers.title' and event_id = tests.event_id('a1')), tests.user_id('editor_a'),
  'the stored editor is the real caller, not the client-supplied value');

insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (tests.org_id('a'), tests.event_id('a2'), tests.user_id('owner_a'), array['organiser_owner']);
select tests.as_user('owner_a', 'aal2');
select throws_ok($$update public.event_labels set key = 'speakers.heading' where key = 'speakers.title' and event_id = tests.event_id('a1')$$, '42501', null, 'the key of an override cannot change');
select throws_ok($$update public.event_labels set event_id = tests.event_id('a2') where key = 'speakers.title' and event_id = tests.event_id('a1')$$, '42501', null,
  'an owner of two events cannot move an override from one to the other');
select throws_ok($$update public.event_labels set organisation_id = tests.org_id('b') where key = 'speakers.title' and event_id = tests.event_id('a1')$$, '42501', null,
  'the organisation of an override cannot change');
select lives_ok($$update public.event_labels set value = 'The speakers' where key = 'speakers.title' and event_id = tests.event_id('a1')$$, 'the value can still be changed');

-- --------------------------------------------------------------------- lifecycle
select tests.as_postgres();
delete from auth.users where id = tests.user_id('editor_a');
select ok((select updated_by is null from public.event_labels where key = 'agenda.title' and event_id = tests.event_id('a1')),
  'deleting the editing account clears updated_by');
select is((select value from public.event_labels where key = 'agenda.title' and event_id = tests.event_id('a1')), 'Schedule', 'the wording written by the deleted account is still there');

delete from public.events where id = tests.event_id('a2');
select is((select count(*)::int from public.event_labels where event_id = tests.event_id('a2')), 0, 'deleting an event deletes its overrides');

select * from finish();
rollback;
