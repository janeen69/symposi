-- specs/schedule/speakers: replacing a session's speakers is atomic, ordered and permission-checked.
begin;
select plan(21);
select tests.build_fixture();
select tests.as_postgres();
insert into public.speakers (id, organisation_id, event_id, name, is_published) values
  ('00000000-0000-0000-0000-000000e00001', tests.org_id('a'), tests.event_id('a1'), 'First', true),
  ('00000000-0000-0000-0000-000000e00002', tests.org_id('a'), tests.event_id('a1'), 'Second', false),
  ('00000000-0000-0000-0000-000000e00003', tests.org_id('a'), tests.event_id('a2'), 'Sibling', true);
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-000000e00011', tests.org_id('a'), tests.event_id('a1'), 'Draft talk', '2027-05-01 09:00+00', '2027-05-01 10:00+00', false);

-- ----------------------------------------------------------------- an editor replaces the list
select tests.as_user('editor_a', 'aal2');
select is(public.set_session_speakers('00000000-0000-0000-0000-000000e00011', array['00000000-0000-0000-0000-000000e00002', '00000000-0000-0000-0000-000000e00001']::uuid[]), 2, 'an editor sets two speakers and gets the count back');
select is((select array_agg(speaker_id order by sort_order) from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), array['00000000-0000-0000-0000-000000e00002', '00000000-0000-0000-0000-000000e00001']::uuid[], 'the speakers are stored in the order given');
select is((select array_agg(sort_order order by sort_order) from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), array[0, 1], 'positions start at zero');
select is((select count(distinct updated_by)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011' and updated_by = tests.user_id('editor_a')), 1, 'the writer is recorded');
select is(public.set_session_speakers('00000000-0000-0000-0000-000000e00011', array['00000000-0000-0000-0000-000000e00001']::uuid[]), 1, 'a second call replaces the list');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), 1, 'only the new speaker remains');

-- ----------------------------------------------------------------- atomic: a bad entry changes nothing
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', array['00000000-0000-0000-0000-000000e00002', '00000000-0000-0000-0000-000000e00003']::uuid[])$$, '23503', null, 'a speaker of another event fails the whole call');
select is((select array_agg(speaker_id) from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), array['00000000-0000-0000-0000-000000e00001']::uuid[], 'and the session keeps its previous speakers');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', array['00000000-0000-0000-0000-000000e00001', '00000000-0000-0000-0000-000000e00001']::uuid[])$$, '23505', null, 'the same speaker twice fails the whole call');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), 1, 'and the previous list is intact');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', array['00000000-0000-0000-0000-0000000fffff']::uuid[])$$, '23503', null, 'an unknown speaker fails the whole call');

-- ----------------------------------------------------------------- empty and null clear the list
select is(public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[]), 0, 'an empty list clears the speakers');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), 0, 'none remain');
select is(public.set_session_speakers('00000000-0000-0000-0000-000000e00011', null), 0, 'null also clears the speakers');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e0ffff', '{}'::uuid[])$$, '42501', null, 'an unknown session is refused');

-- ----------------------------------------------------------------- everyone else is refused, and nothing changes
select tests.as_postgres();
insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order) values
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-000000e00011', '00000000-0000-0000-0000-000000e00001', 0);
select tests.as_user('attendee_a');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[])$$, '42501', null, 'an attendee is refused');
select tests.as_user('viewer_a', 'aal2');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[])$$, '42501', null, 'an organiser viewer is refused');
select tests.as_user('editor_a', 'aal1');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[])$$, '42501', null, 'an editor at AAL1 is refused');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[])$$, '42501', null, 'an organiser of another organisation is refused');
select tests.as_anon();
select throws_ok($$select public.set_session_speakers('00000000-0000-0000-0000-000000e00011', '{}'::uuid[])$$, '42501', null, 'an anonymous caller may not run the function');
select tests.as_postgres();
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-000000e00011'), 1, 'after every refusal the list is unchanged');

select * from finish();
rollback;
