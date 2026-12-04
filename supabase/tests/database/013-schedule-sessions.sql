-- specs/schedule/sessions and specs/schedule/speakers: speakers, sessions and session_speakers.
begin;
select plan(131);
select tests.build_fixture();
select tests.as_postgres();
insert into public.tracks (id, organisation_id, event_id, name) values ('00000000-0000-0000-0000-0000000d0001', tests.org_id('a'), tests.event_id('a1'), 'Engineering'), ('00000000-0000-0000-0000-0000000d0002', tests.org_id('a'), tests.event_id('a2'), 'Other track');
insert into public.rooms (id, organisation_id, event_id, name) values ('00000000-0000-0000-0000-0000000d0011', tests.org_id('a'), tests.event_id('a1'), 'Hall A'), ('00000000-0000-0000-0000-0000000d0012', tests.org_id('a'), tests.event_id('a2'), 'Other room');
insert into public.session_types (id, organisation_id, event_id, name) values ('00000000-0000-0000-0000-0000000d0021', tests.org_id('a'), tests.event_id('a1'), 'Workshop'), ('00000000-0000-0000-0000-0000000d0022', tests.org_id('a'), tests.event_id('a2'), 'Other type');
insert into public.speakers (id, organisation_id, event_id, name, is_published) values
  ('00000000-0000-0000-0000-0000000d0031', tests.org_id('a'), tests.event_id('a1'), 'Ada Lovelace', true), ('00000000-0000-0000-0000-0000000d0032', tests.org_id('a'), tests.event_id('a1'), 'Draft Speaker', false), ('00000000-0000-0000-0000-0000000d0033', tests.org_id('a'), tests.event_id('a2'), 'Sibling Speaker', true), ('00000000-0000-0000-0000-0000000d0034', tests.org_id('b'), tests.event_id('b1'), 'Other Org Speaker', true);
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published, track_id, room_id, session_type_id) values
  ('00000000-0000-0000-0000-0000000d0041', tests.org_id('a'), tests.event_id('a1'), 'Keynote', '2027-05-01 09:00+00', '2027-05-01 10:00+00', true, '00000000-0000-0000-0000-0000000d0001', '00000000-0000-0000-0000-0000000d0011', '00000000-0000-0000-0000-0000000d0021'),
  ('00000000-0000-0000-0000-0000000d0042', tests.org_id('a'), tests.event_id('a1'), 'Draft session', '2027-05-01 11:00+00', '2027-05-01 12:00+00', false, null, null, null),
  ('00000000-0000-0000-0000-0000000d0043', tests.org_id('a'), tests.event_id('a2'), 'Sibling session', '2027-06-01 09:00+00', '2027-06-01 10:00+00', true, null, null, null),
  ('00000000-0000-0000-0000-0000000d0044', tests.org_id('b'), tests.event_id('b1'), 'Other org session', '2027-05-01 09:00+00', '2027-05-01 10:00+00', true, null, null, null);
insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order) values
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0041', '00000000-0000-0000-0000-0000000d0031', 0), (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0041', '00000000-0000-0000-0000-0000000d0032', 1), (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0031', 0);

-- ============================================================ who reads what
select tests.as_user('attendee_a', 'aal1');
select is(tests.content_count('sessions', 'a1'), 1, 'sessions: an attendee reads 1');
select is(tests.content_count('speakers', 'a1'), 1, 'speakers: an attendee reads 1');
select is(tests.content_count('session_speakers', 'a1'), 1, 'session_speakers: an attendee reads 1');
select tests.as_user('speaker_a', 'aal1');
select is(tests.content_count('sessions', 'a1'), 1, 'sessions: a speaker reads 1');
select is(tests.content_count('speakers', 'a1'), 1, 'speakers: a speaker reads 1');
select is(tests.content_count('session_speakers', 'a1'), 1, 'session_speakers: a speaker reads 1');
select tests.as_user('sponsor_lead_a', 'aal1');
select is(tests.content_count('sessions', 'a1'), 1, 'sessions: sponsor staff reads 1');
select is(tests.content_count('speakers', 'a1'), 1, 'speakers: sponsor staff reads 1');
select is(tests.content_count('session_speakers', 'a1'), 1, 'session_speakers: sponsor staff reads 1');
select tests.as_user('viewer_a', 'aal2');
select is(tests.content_count('sessions', 'a1'), 2, 'sessions: an organiser viewer (AAL2) reads 2');
select is(tests.content_count('speakers', 'a1'), 2, 'speakers: an organiser viewer (AAL2) reads 2');
select is(tests.content_count('session_speakers', 'a1'), 3, 'session_speakers: an organiser viewer (AAL2) reads 3');
select tests.as_user('owner_a', 'aal2');
select is(tests.content_count('sessions', 'a1'), 2, 'sessions: an organiser owner (AAL2) reads 2');
select is(tests.content_count('speakers', 'a1'), 2, 'speakers: an organiser owner (AAL2) reads 2');
select is(tests.content_count('session_speakers', 'a1'), 3, 'session_speakers: an organiser owner (AAL2) reads 3');
select tests.as_user('owner_a', 'aal1');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: an organiser at AAL1 reads 0');
select is(tests.content_count('speakers', 'a1'), 0, 'speakers: an organiser at AAL1 reads 0');
select is(tests.content_count('session_speakers', 'a1'), 0, 'session_speakers: an organiser at AAL1 reads 0');
select tests.as_user('outsider', 'aal1');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: a signed-in non-member reads 0');
select is(tests.content_count('speakers', 'a1'), 0, 'speakers: a signed-in non-member reads 0');
select is(tests.content_count('session_speakers', 'a1'), 0, 'session_speakers: a signed-in non-member reads 0');
select tests.as_user('attendee_b', 'aal1');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: a user of another organisation reads 0');
select is(tests.content_count('speakers', 'a1'), 0, 'speakers: a user of another organisation reads 0');
select is(tests.content_count('session_speakers', 'a1'), 0, 'session_speakers: a user of another organisation reads 0');
select tests.as_user('owner_b', 'aal2');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: an organiser of another organisation reads 0');
select is(tests.content_count('speakers', 'a1'), 0, 'speakers: an organiser of another organisation reads 0');
select is(tests.content_count('session_speakers', 'a1'), 0, 'session_speakers: an organiser of another organisation reads 0');
select tests.as_user('attendee_a', 'aal1');
select is(tests.content_count('sessions', 'a2'), 0, 'sessions: an attendee of a sibling event reads 0');
select is(tests.content_count('speakers', 'a2'), 0, 'speakers: an attendee of a sibling event reads 0');
select is(tests.content_count('session_speakers', 'a2'), 0, 'session_speakers: an attendee of a sibling event reads 0');
select tests.as_anon();
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: anonymous reads nothing');
select is(tests.content_count('speakers', 'a1'), 0, 'speakers: anonymous reads nothing');
select is(tests.content_count('session_speakers', 'a1'), 0, 'session_speakers: anonymous reads nothing');
-- a draft event shows nothing to attendees
select tests.as_postgres();
update public.events set status = 'draft' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: an attendee reads nothing while the event is a draft');
select tests.as_postgres();
update public.events set status = 'live' where id = tests.event_id('a1');

-- unpublishing takes effect at once
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.sessions set is_published = false where id = '00000000-0000-0000-0000-0000000d0041'$$), 1, 'sessions: an editor unpublishes a session');
select tests.as_user('attendee_a');
select is(tests.content_count('sessions', 'a1'), 0, 'sessions: the attendee no longer reads it');
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.sessions set is_published = true where id = '00000000-0000-0000-0000-0000000d0041'$$), 1, 'sessions: and republishes it');

-- a link is readable only when both ends are
select tests.as_user('attendee_a');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-0000000d0041' and speaker_id = '00000000-0000-0000-0000-0000000d0032'), 0, 'session_speakers: a link to an unpublished speaker is hidden');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-0000000d0042'), 0, 'session_speakers: a link of an unpublished session is hidden');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-0000000d0041' and speaker_id = '00000000-0000-0000-0000-0000000d0031'), 1, 'session_speakers: a link of a published session and speaker is readable');

-- ============================================================ writes
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at) values ('00000000-0000-0000-0000-0000000d0051', tests.org_id('a'), tests.event_id('a1'), 'New', '2027-05-02 09:00+00', '2027-05-02 10:00+00')$$, 'sessions: an editor creates a session with just a title and times');
select lives_ok($$insert into public.speakers (id, organisation_id, event_id, name) values ('00000000-0000-0000-0000-0000000d0061', tests.org_id('a'), tests.event_id('a1'), 'New Speaker')$$, 'speakers: an editor creates a speaker with just a name');
select tests.as_postgres();
select is((select is_published from public.sessions where id = '00000000-0000-0000-0000-0000000d0051'), false, 'sessions: a new session is unpublished');
select is((select is_published from public.speakers where id = '00000000-0000-0000-0000-0000000d0061'), false, 'speakers: a new speaker is unpublished');
select is((select updated_by from public.sessions where id = '00000000-0000-0000-0000-0000000d0051'), tests.user_id('editor_a'), 'sessions: the writer is recorded');
select is((select room_id from public.sessions where id = '00000000-0000-0000-0000-0000000d0051'), null, 'sessions: no room, track or type by default');
select lives_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Keynote', '2027-05-03 09:00+00', '2027-05-03 10:00+00')$$, 'sessions: two sessions may share a title');
select tests.as_user('owner_a', 'aal2');
select throws_ok($$update public.sessions set event_id = tests.event_id('a2') where id = '00000000-0000-0000-0000-0000000d0051'$$, '42501', null, 'sessions: a session cannot be moved to another event');
select throws_ok($$update public.speakers set event_id = tests.event_id('a2') where id = '00000000-0000-0000-0000-0000000d0061'$$, '42501', null, 'speakers: a speaker cannot be moved to another event');
select is(tests.rows_affected($$update public.sessions set title = 'Renamed', room_id = '00000000-0000-0000-0000-0000000d0011', track_id = '00000000-0000-0000-0000-0000000d0001', session_type_id = '00000000-0000-0000-0000-0000000d0021' where id = '00000000-0000-0000-0000-0000000d0051'$$), 1, 'sessions: an owner changes title and links to this event''s lists');

select tests.as_postgres();
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '2027-05-04 09:00+00', '2027-05-04 09:00+00')$$, '23514', null, 'sessions: an end equal to the start is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '2027-05-04 10:00+00', '2027-05-04 09:00+00')$$, '23514', null, 'sessions: an end before the start is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), '  ', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23514', null, 'sessions: a blank title is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), repeat('x', 161), '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23514', null, 'sessions: a title over 160 characters is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, abstract_md, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '  ', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23514', null, 'sessions: a blank abstract is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, abstract_md, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', repeat('x', 10001), '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23514', null, 'sessions: an abstract over 10000 characters is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, room_id, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '00000000-0000-0000-0000-0000000d0012', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23503', null, 'sessions: a room of another event is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, track_id, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '00000000-0000-0000-0000-0000000d0002', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23503', null, 'sessions: a track of another event is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, session_type_id, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', '00000000-0000-0000-0000-0000000d0022', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23503', null, 'sessions: a session type of another event is rejected');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, sort_order, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'X', -1, '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '23514', null, 'sessions: a negative order is rejected');
select throws_ok($$update public.sessions set room_id = '00000000-0000-0000-0000-0000000d0012' where id = '00000000-0000-0000-0000-0000000d0041'$$, '23503', null, 'sessions: a session cannot be changed to a room of another event');
select lives_ok($$insert into public.sessions (organisation_id, event_id, title, abstract_md, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), '<b>Markup</b>', '<script>x</script>', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, 'sessions: markup is stored as typed');
select is((select abstract_md from public.sessions where event_id = tests.event_id('a1') and title = '<b>Markup</b>'), '<script>x</script>', 'sessions: and returned unchanged');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'ada lovelace ')$$, '23505', null, 'speakers: a name differing by case and trailing space is rejected');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), E'  ADA LOVELACE\t')$$, '23505', null, 'speakers: surrounding whitespace of any kind is ignored for uniqueness');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), '  ')$$, '23514', null, 'speakers: a blank name is rejected');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), repeat('x', 121))$$, '23514', null, 'speakers: a name over 120 characters is rejected');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name, job_title) values (tests.org_id('a'), tests.event_id('a1'), 'T1', repeat('x', 121))$$, '23514', null, 'speakers: a job title over 120 characters is rejected');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name, company) values (tests.org_id('a'), tests.event_id('a1'), 'T2', '  ')$$, '23514', null, 'speakers: a blank company is rejected');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name, bio_md) values (tests.org_id('a'), tests.event_id('a1'), 'T3', repeat('x', 5001))$$, '23514', null, 'speakers: a biography over 5000 characters is rejected');
select lives_ok($$insert into public.speakers (organisation_id, event_id, name, bio_md) values (tests.org_id('a'), tests.event_id('a1'), 'Bio at the limit', repeat('y', 5000))$$, 'speakers: a biography of exactly 5000 characters is accepted');
select lives_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a2'), 'Ada Lovelace')$$, 'speakers: the same name is fine in another event');
select lives_ok($$insert into public.speakers (organisation_id, event_id, name, company) values (tests.org_id('a'), tests.event_id('a1'), 'Markup Person', '<i>Acme</i>')$$, 'speakers: markup in a company is stored as typed');
select is((select company from public.speakers where event_id = tests.event_id('a1') and name = 'Markup Person'), '<i>Acme</i>', 'speakers: and returned unchanged');
-- ============================================================ links
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0033')$$, '23503', null, 'session_speakers: a speaker of another event cannot be linked');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0043', '00000000-0000-0000-0000-0000000d0031')$$, '23503', null, 'session_speakers: a session of another event cannot be linked');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0041', '00000000-0000-0000-0000-0000000d0031')$$, '23505', null, 'session_speakers: a speaker is linked once per session');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032', -1)$$, '23514', null, 'session_speakers: a negative order is rejected');

-- ============================================================ denials

select tests.as_user('attendee_a', 'aal1');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: an attendee cannot create');
select is(tests.rows_affected($$update public.sessions set title = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'sessions: an attendee cannot update');
select is(tests.rows_affected($$delete from public.sessions where event_id = tests.event_id('a1')$$), 0, 'sessions: an attendee cannot delete');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: an attendee cannot create');
select is(tests.rows_affected($$update public.speakers set name = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'speakers: an attendee cannot update');
select is(tests.rows_affected($$delete from public.speakers where event_id = tests.event_id('a1')$$), 0, 'speakers: an attendee cannot delete');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: an attendee cannot create');
select is(tests.rows_affected($$delete from public.session_speakers where event_id = tests.event_id('a1')$$), 0, 'session_speakers: an attendee cannot delete');
select tests.as_user('speaker_a', 'aal1');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: a speaker-role member cannot create');
select is(tests.rows_affected($$update public.sessions set title = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'sessions: a speaker-role member cannot update');
select is(tests.rows_affected($$delete from public.sessions where event_id = tests.event_id('a1')$$), 0, 'sessions: a speaker-role member cannot delete');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: a speaker-role member cannot create');
select is(tests.rows_affected($$update public.speakers set name = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'speakers: a speaker-role member cannot update');
select is(tests.rows_affected($$delete from public.speakers where event_id = tests.event_id('a1')$$), 0, 'speakers: a speaker-role member cannot delete');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: a speaker-role member cannot create');
select is(tests.rows_affected($$delete from public.session_speakers where event_id = tests.event_id('a1')$$), 0, 'session_speakers: a speaker-role member cannot delete');
select tests.as_user('viewer_a', 'aal2');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: an organiser viewer cannot create');
select is(tests.rows_affected($$update public.sessions set title = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser viewer cannot update');
select is(tests.rows_affected($$delete from public.sessions where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser viewer cannot delete');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: an organiser viewer cannot create');
select is(tests.rows_affected($$update public.speakers set name = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser viewer cannot update');
select is(tests.rows_affected($$delete from public.speakers where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser viewer cannot delete');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: an organiser viewer cannot create');
select is(tests.rows_affected($$delete from public.session_speakers where event_id = tests.event_id('a1')$$), 0, 'session_speakers: an organiser viewer cannot delete');
select tests.as_user('editor_a', 'aal1');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: an organiser editor at AAL1 cannot create');
select is(tests.rows_affected($$update public.sessions set title = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser editor at AAL1 cannot update');
select is(tests.rows_affected($$delete from public.sessions where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser editor at AAL1 cannot delete');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: an organiser editor at AAL1 cannot create');
select is(tests.rows_affected($$update public.speakers set name = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser editor at AAL1 cannot update');
select is(tests.rows_affected($$delete from public.speakers where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser editor at AAL1 cannot delete');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: an organiser editor at AAL1 cannot create');
select is(tests.rows_affected($$delete from public.session_speakers where event_id = tests.event_id('a1')$$), 0, 'session_speakers: an organiser editor at AAL1 cannot delete');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: an organiser of another organisation cannot create');
select is(tests.rows_affected($$update public.sessions set title = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser of another organisation cannot update');
select is(tests.rows_affected($$delete from public.sessions where event_id = tests.event_id('a1')$$), 0, 'sessions: an organiser of another organisation cannot delete');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: an organiser of another organisation cannot create');
select is(tests.rows_affected($$update public.speakers set name = 'Nope' where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser of another organisation cannot update');
select is(tests.rows_affected($$delete from public.speakers where event_id = tests.event_id('a1')$$), 0, 'speakers: an organiser of another organisation cannot delete');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: an organiser of another organisation cannot create');
select is(tests.rows_affected($$delete from public.session_speakers where event_id = tests.event_id('a1')$$), 0, 'session_speakers: an organiser of another organisation cannot delete');
select tests.as_anon();
select throws_ok($$insert into public.sessions (organisation_id, event_id, title, start_at, end_at) values (tests.org_id('a'), tests.event_id('a1'), 'Nope', '2027-05-04 09:00+00', '2027-05-04 10:00+00')$$, '42501', null, 'sessions: anonymous cannot create');
select throws_ok($$insert into public.speakers (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Nope')$$, '42501', null, 'speakers: anonymous cannot create');
select throws_ok($$insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000d0042', '00000000-0000-0000-0000-0000000d0032')$$, '42501', null, 'session_speakers: anonymous cannot create');
-- ============================================================ deletes
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$delete from public.tracks where id = '00000000-0000-0000-0000-0000000d0001'$$), 1, 'an editor deletes a track that a session uses');
select is(tests.rows_affected($$delete from public.rooms where id = '00000000-0000-0000-0000-0000000d0011'$$), 1, 'an editor deletes a room that a session uses');
select is(tests.rows_affected($$delete from public.session_types where id = '00000000-0000-0000-0000-0000000d0021'$$), 1, 'an editor deletes a session type that a session uses');
select tests.as_postgres();
select is((select count(*)::int from public.sessions where id = '00000000-0000-0000-0000-0000000d0041' and track_id is null and room_id is null and session_type_id is null and event_id = tests.event_id('a1')), 1, 'the session remains with no track, room or type, and keeps its event');
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$delete from public.speakers where id = '00000000-0000-0000-0000-0000000d0031'$$), 1, 'an editor deletes a speaker who is linked to sessions');
select tests.as_postgres();
select is((select count(*)::int from public.session_speakers where speaker_id = '00000000-0000-0000-0000-0000000d0031'), 0, 'the speaker''s links are removed');
select is((select count(*)::int from public.sessions where id in ('00000000-0000-0000-0000-0000000d0041', '00000000-0000-0000-0000-0000000d0042')), 2, 'and the sessions remain');
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-0000000d0041'), 1, 'the other speaker of the session stays linked');
delete from public.sessions where id = '00000000-0000-0000-0000-0000000d0041';
select is((select count(*)::int from public.session_speakers where session_id = '00000000-0000-0000-0000-0000000d0041'), 0, 'deleting a session removes its links');
delete from public.events where id = tests.event_id('a2');
select is((select count(*)::int from public.sessions where event_id = tests.event_id('a2')) + (select count(*)::int from public.speakers where event_id = tests.event_id('a2')), 0, 'deleting an event deletes its sessions and speakers');

select * from finish();
rollback;
