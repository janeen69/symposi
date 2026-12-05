-- specs/schedule/session-feedback, schedule/sessions (feedback code), tenancy (feedback window):
-- feedback is the author's, readable by organisers of the event (AAL2), and nobody else's.
begin;
select plan(80);
select tests.build_fixture();
select tests.as_postgres();
-- Sessions in the past (so "not before the start" holds), one in the future, one draft, and one of each other event.
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-0000000e0001', tests.org_id('a'), tests.event_id('a1'), 'Keynote', '2020-05-01 09:00+00', '2020-05-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000e0002', tests.org_id('a'), tests.event_id('a1'), 'Draft session', '2020-05-01 11:00+00', '2020-05-01 12:00+00', false),
  ('00000000-0000-0000-0000-0000000e0003', tests.org_id('a'), tests.event_id('a2'), 'Sibling session', '2020-06-01 09:00+00', '2020-06-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000e0004', tests.org_id('a'), tests.event_id('a1'), 'Future session', '2999-05-01 09:00+00', '2999-05-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000e0005', tests.org_id('b'), tests.event_id('b1'), 'Other org session', '2020-05-01 09:00+00', '2020-05-01 10:00+00', true);
-- editor_a is also an attendee; display names for the author lookup.
update public.event_memberships set roles = array['organiser_editor', 'attendee'] where user_id = tests.user_id('editor_a') and event_id = tests.event_id('a1');
update public.profiles set display_name = 'Alice Attendee' where user_id = tests.user_id('attendee_a');

-- ----------------------------------------------------------------- the feedback code and the window (sessions, events)
select ok((select bool_and(feedback_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{5}$') from public.sessions), 'every session has a generated code of the agreed alphabet and length');
select is((select count(distinct feedback_code)::int from public.sessions where id::text like '%e000%'), 5, 'each new session gets its own code');
select is((select feedback_window_hours from public.events where id = tests.event_id('a1')), 24, 'an event defaults to a 24 hour window');
select throws_ok($$update public.events set feedback_window_hours = -1 where id = tests.event_id('a1')$$, '23514', null, 'a negative window is refused');
select throws_ok($$update public.events set feedback_window_hours = 721 where id = tests.event_id('a1')$$, '23514', null, 'a window above 720 is refused');
select throws_ok($$update public.sessions set feedback_code = 'abc' where id = '00000000-0000-0000-0000-0000000e0001'$$, '23514', null, 'a malformed code is refused');
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.events set feedback_window_hours = 48 where id = tests.event_id('a1')$$), 1, 'an organiser editor changes the window');
select is((select feedback_window_hours from public.events where id = tests.event_id('a1')), 48, 'and it is stored');
select tests.as_user('viewer_a', 'aal2');
select is(tests.rows_affected($$update public.events set feedback_window_hours = 1 where id = tests.event_id('a1')$$), 0, 'a viewer cannot change the window');
select tests.as_user('attendee_a', 'aal1');
select is(tests.rows_affected($$update public.events set feedback_window_hours = 1 where id = tests.event_id('a1')$$), 0, 'an attendee cannot change the window');
select is((select feedback_code from public.sessions where id = '00000000-0000-0000-0000-0000000e0001') ~ '^[A-Z2-9]{5}$', true, 'an attendee reads the code of a published session');
select is((select count(*)::int from public.sessions where id = '00000000-0000-0000-0000-0000000e0002'), 0, 'but not of a draft session');
select is((select count(*)::int from public.sessions where id = '00000000-0000-0000-0000-0000000e0003'), 0, 'nor of a session of an event they do not belong to');
select tests.as_user('owner_b', 'aal2');
select is(tests.rows_affected($$update public.events set feedback_window_hours = 1 where id = tests.event_id('a1')$$), 0, 'an organiser of another organisation cannot change the window');
select is((select count(*)::int from public.sessions where id = '00000000-0000-0000-0000-0000000e0001'), 0, 'nor read the sessions or their codes');

-- ----------------------------------------------------------------- renewing a code
select tests.as_postgres();
create temp table old_code as select feedback_code from public.sessions where id = '00000000-0000-0000-0000-0000000e0001';
grant select on old_code to authenticated;
select tests.as_user('editor_a', 'aal2');
select lives_ok($$select public.regenerate_feedback_code('00000000-0000-0000-0000-0000000e0001')$$, 'an editor renews a code');
select isnt((select feedback_code from public.sessions where id = '00000000-0000-0000-0000-0000000e0001'), (select feedback_code from old_code), 'and it is a new one');
select is((select title from public.sessions where id = '00000000-0000-0000-0000-0000000e0001'), 'Keynote', 'the session is otherwise unchanged');
select tests.as_user('viewer_a', 'aal2');
select throws_ok($$select public.regenerate_feedback_code('00000000-0000-0000-0000-0000000e0001')$$, '42501', null, 'a viewer cannot renew it');
select tests.as_user('attendee_a', 'aal1');
select throws_ok($$select public.regenerate_feedback_code('00000000-0000-0000-0000-0000000e0001')$$, '42501', null, 'an attendee cannot renew it');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$select public.regenerate_feedback_code('00000000-0000-0000-0000-0000000e0001')$$, '42501', null, 'another organisation cannot renew it');
select tests.as_anon();
select throws_ok($$select public.regenerate_feedback_code('00000000-0000-0000-0000-0000000e0001')$$, '42501', null, 'an anonymous caller cannot renew it');

-- ----------------------------------------------------------------- the author gives feedback
select tests.as_user('attendee_a', 'aal1');
select lives_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating, comment) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 4, 'Great talk')$$, 'an attendee leaves feedback on a published session that has started (user_id defaults to the caller)');
select is((select count(*)::int from public.session_feedback), 1, 'and reads it back');
select is((select user_id from public.session_feedback), tests.user_id('attendee_a'), 'the row belongs to the caller');
select lives_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 5) on conflict (user_id, session_id) do update set rating = excluded.rating, comment = excluded.comment, submitted_at = excluded.submitted_at$$, 'submitting again replaces it');
select is((select count(*)::int from public.session_feedback), 1, 'and there is still one row');
select is((select rating::int from public.session_feedback), 5, 'with the new rating');
select is((select comment from public.session_feedback), null, 'and the comment is the new (empty) one');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '23505', null, 'a plain duplicate insert is refused by the key');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0002', 3)$$, '42501', null, 'an unpublished session is refused');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0004', 3)$$, '42501', null, 'a session that has not started is refused');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-000000ffffff', 3)$$, '42501', null, 'an unknown session is refused');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a2'), '00000000-0000-0000-0000-0000000e0003', 3)$$, '42501', null, 'a session of an event the person does not belong to is refused');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a2'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '42501', null, 'feedback cannot carry another event than its session');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, user_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '42501', null, 'nobody can leave feedback as someone else');
select tests.as_postgres();
update public.events set status = 'published' where id = tests.event_id('a1');
select tests.as_user('attendee_a', 'aal1');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating, comment) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 0, null)$$, '23514', null, 'a rating below 1 is refused');
select throws_ok($$update public.session_feedback set rating = 6$$, '23514', null, 'a rating above 5 is refused');
select throws_ok($$update public.session_feedback set comment = '   '$$, '23514', null, 'a blank comment is refused');
select throws_ok($$update public.session_feedback set comment = repeat('x', 2001)$$, '23514', null, 'a comment above the limit is refused');
select lives_ok($$update public.session_feedback set comment = repeat('x', 2000)$$, 'a comment at the limit is accepted');

-- ----------------------------------------------------------------- timestamps
select tests.as_postgres();
update public.session_feedback set created_at = '2001-01-01', updated_at = '2001-01-01', submitted_at = '2002-02-02' where user_id = tests.user_id('attendee_a');
select tests.as_user('attendee_a', 'aal1');
select lives_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating, created_at, updated_at) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 1, '2001-01-01', '2001-01-01') on conflict (user_id, session_id) do update set rating = excluded.rating, created_at = excluded.created_at$$, 'a client may send a created_at, and an edit may try to change it');
select is((select created_at from public.session_feedback), '2001-01-01'::timestamptz, 'but an edit keeps the original created_at');
select cmp_ok((select updated_at from public.session_feedback), '>', '2001-01-01'::timestamptz, 'and moves updated_at forward');
select tests.as_user('speaker_a', 'aal1');
select lives_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating, created_at, submitted_at) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 2, '2001-01-01', '2020-05-01 09:30+00')$$, 'a new row may carry a created_at and a device time');
select cmp_ok((select created_at from public.session_feedback), '>', '2020-01-01'::timestamptz, 'the stored created_at is the server time, not the one sent');
select is((select submitted_at from public.session_feedback), '2020-05-01 09:30+00'::timestamptz, 'while submitted_at is kept as sent by the device');

-- ----------------------------------------------------------------- the author changes only their own row, and the keys do not move
select is(tests.rows_affected($$update public.session_feedback set rating = 1 where user_id = tests.user_id('attendee_a')$$), 0, 'someone else cannot change a person''s feedback');
select throws_ok($$update public.session_feedback set user_id = tests.user_id('attendee_a')$$, '42501', null, 'a row cannot be handed to another person');
select throws_ok($$update public.session_feedback set session_id = '00000000-0000-0000-0000-0000000e0003', event_id = tests.event_id('a2')$$, '42501', null, 'a row cannot be moved to another session or event');
select is(tests.rows_affected($$delete from public.session_feedback$$), 0, 'nobody deletes feedback directly (no delete policy)');

-- ----------------------------------------------------------------- who reads
select is((select count(*)::int from public.session_feedback), 1, 'a speaker-only member sees only their own row');
select tests.as_user('attendee_a', 'aal1');
select is((select count(*)::int from public.session_feedback), 1, 'an attendee sees only their own row');
select tests.as_user('editor_a', 'aal2');
select is((select count(*)::int from public.session_feedback), 2, 'an organiser editor at AAL2 sees every row of the event');
select lives_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 3)$$, 'an organiser who is also an attendee may leave feedback');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.session_feedback), 3, 'an organiser owner sees all of them');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '42501', null, 'an organiser who is not a member cannot leave feedback');
select tests.as_user('viewer_a', 'aal2');
select is((select count(*)::int from public.session_feedback), 3, 'an organiser viewer sees all of them');
select is((select count(*)::int from public.session_feedback where event_id = tests.event_id('a1') and user_id = tests.user_id('attendee_a')), 1, 'with the author identifiable');
select tests.as_user('viewer_a', 'aal1');
select is((select count(*)::int from public.session_feedback), 0, 'an organiser without AAL2 sees none');
select tests.as_user('owner_a2', 'aal2');
select is((select count(*)::int from public.session_feedback), 0, 'an organiser of the other event of the organisation sees none');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.session_feedback), 0, 'an organiser of another organisation sees none');
select tests.as_user('attendee_b', 'aal1');
select is((select count(*)::int from public.session_feedback), 0, 'an attendee of another organisation sees none');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '42501', null, 'and cannot leave feedback here');
select tests.as_anon();
select is((select count(*)::int from public.session_feedback), 0, 'an anonymous caller reads nothing');
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, user_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a'), '00000000-0000-0000-0000-0000000e0001', 3)$$, '42501', null, 'or writes');

-- ----------------------------------------------------------------- what an organiser can read about an author (design task 1.3)
select tests.as_user('viewer_a', 'aal2');
select is((select display_name from public.profiles where user_id = tests.user_id('attendee_a')), 'Alice Attendee', 'an organiser at AAL2 reads the display name of an attendee of their event');
select tests.as_user('viewer_a', 'aal1');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 0, 'but not without AAL2');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 0, 'and an organiser of another organisation reads no name');

-- ----------------------------------------------------------------- the summary
select tests.as_user('owner_a', 'aal2');
select is((select feedback_count from public.session_feedback_summary where session_id = '00000000-0000-0000-0000-0000000e0001'), 3, 'an organiser sees the count per session');
select is((select average_rating from public.session_feedback_summary where session_id = '00000000-0000-0000-0000-0000000e0001'), 2.00::numeric, 'and the average rating');
select tests.as_user('attendee_a', 'aal1');
select is((select feedback_count from public.session_feedback_summary where session_id = '00000000-0000-0000-0000-0000000e0001'), 1, 'an attendee''s summary counts only their own row');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.session_feedback_summary), 0, 'an organiser of another organisation sees no summary');
select tests.as_anon();
select throws_ok($$select * from public.session_feedback_summary$$, '42501', null, 'an anonymous caller may not read the summary');

-- ----------------------------------------------------------------- the row follows its session, event and author
select tests.as_postgres();
update public.sessions set is_published = false where id = '00000000-0000-0000-0000-0000000e0001';
select is((select count(*)::int from public.session_feedback), 3, 'unpublishing a session keeps its feedback');
update public.sessions set is_published = true where id = '00000000-0000-0000-0000-0000000e0001';
select is((select count(*)::int from public.session_feedback), 3, 'and publishing it again brings it back as it was');
delete from auth.users where id = tests.user_id('attendee_a');
select is((select count(*)::int from public.session_feedback), 2, 'deleting an account deletes its feedback');
delete from public.sessions where id = '00000000-0000-0000-0000-0000000e0001';
select is((select count(*)::int from public.session_feedback), 0, 'deleting a session deletes its feedback');
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-0000000e0006', tests.org_id('a'), tests.event_id('a1'), 'Again', '2020-05-02 09:00+00', '2020-05-02 10:00+00', true);
insert into public.session_feedback (organisation_id, event_id, user_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000e0006', 4);
select throws_ok($$insert into public.session_feedback (organisation_id, event_id, user_id, session_id, rating) values (tests.org_id('a'), tests.event_id('a2'), tests.user_id('owner_a'), '00000000-0000-0000-0000-0000000e0006', 4)$$, '23503', null, 'the database itself refuses a session of another event');
delete from public.events where id = tests.event_id('a1');
select is((select count(*)::int from public.session_feedback), 0, 'deleting an event deletes its feedback');

select * from finish();
rollback;
