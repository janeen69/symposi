-- specs/polls/event-polls: polls and their answers. Attendees and speakers read published and ended polls of
-- their event; organisers (AAL2) read all; editors write; the answers are frozen after the first publish.
begin;
select plan(78);
select tests.build_fixture();
select tests.as_postgres();
-- A helper that finds an answer by its label whatever the caller may read.
create function tests.opt(p_poll uuid, p_label text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.poll_options where poll_id = p_poll and label = p_label $$;
grant execute on function tests.opt(uuid, text) to anon, authenticated;

insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-0000000e0001', tests.org_id('a'), tests.event_id('a1'), 'Keynote', '2020-05-01 09:00+00', '2020-05-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000e0003', tests.org_id('a'), tests.event_id('a2'), 'Sibling session', '2020-06-01 09:00+00', '2020-06-01 10:00+00', true);

-- Polls are made as drafts, given answers, then moved to their state (a trigger needs two answers to leave draft).
insert into public.polls (id, organisation_id, event_id, question) values
  ('00000000-0000-0000-0000-00000000a001', tests.org_id('a'), tests.event_id('a1'), 'Published poll'),
  ('00000000-0000-0000-0000-00000000a002', tests.org_id('a'), tests.event_id('a1'), 'Draft poll'),
  ('00000000-0000-0000-0000-00000000a003', tests.org_id('a'), tests.event_id('a1'), 'Archived poll'),
  ('00000000-0000-0000-0000-00000000a004', tests.org_id('a'), tests.event_id('a1'), 'Ended poll'),
  ('00000000-0000-0000-0000-00000000a005', tests.org_id('a'), tests.event_id('a2'), 'Sibling event poll'),
  ('00000000-0000-0000-0000-00000000a006', tests.org_id('b'), tests.event_id('b1'), 'Other organisation poll');
insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order)
  select p.organisation_id, p.event_id, p.id, o.label, o.n
  from public.polls p cross join (values ('A', 0), ('B', 1), ('C', 2)) as o(label, n)
  where p.organisation_id in (tests.org_id('a'), tests.org_id('b')); -- only the polls made here, not the seed's
update public.polls set status = 'published' where id in ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000a005', '00000000-0000-0000-0000-00000000a006');
update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-00000000a003';
update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-00000000a004';

-- ----------------------------------------------------------------- who reads what
select tests.as_user('attendee_a', 'aal1');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 2, 'an attendee reads the published and the ended poll of their event');
select is((select count(*)::int from public.polls where question in ('Draft poll', 'Archived poll')), 0, 'but not a draft or an archived one');
select is((select count(*)::int from public.polls where event_id <> tests.event_id('a1')), 0, 'nor a poll of another event or organisation');
select is((select count(*)::int from public.poll_options where poll_id = '00000000-0000-0000-0000-00000000a001'), 3, 'they read the answers of a published poll');
select is((select count(*)::int from public.poll_options where poll_id in ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-00000000a003')), 0, 'but not those of a draft or archived poll');
select tests.as_user('speaker_a', 'aal1');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 2, 'a speaker of the event reads the same two');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 4, 'an organiser owner at AAL2 reads every poll including draft and archived');
select tests.as_user('editor_a', 'aal2');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 4, 'an editor too');
select tests.as_user('viewer_a', 'aal2');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 4, 'and a viewer');
select is((select count(*)::int from public.poll_options where event_id = tests.event_id('a1')), 12, 'with all their answers');
select tests.as_user('viewer_a', 'aal1');
select is((select count(*)::int from public.polls), 0, 'a viewer without AAL2 reads none (not a member of the event either)');
select tests.as_user('owner_a2', 'aal2');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 0, 'an organiser of another event of the organisation reads none of this event');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 0, 'an organiser of another organisation reads none');
select tests.as_user('attendee_b', 'aal1');
select is((select count(*)::int from public.polls where event_id = tests.event_id('a1')), 0, 'an attendee of another organisation reads none');
select tests.as_anon();
select is((select count(*)::int from public.polls), 0, 'an anonymous caller reads none');

-- ----------------------------------------------------------------- who writes
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.polls (id, organisation_id, event_id, question) values ('00000000-0000-0000-0000-00000000b001', tests.org_id('a'), tests.event_id('a1'), 'New poll')$$, 'an editor creates a poll');
select is((select status || '/' || results_visibility || '/' || allow_vote_change::text from public.polls where id = '00000000-0000-0000-0000-00000000b001'), 'draft/never/false', 'which starts as a draft, results hidden, votes not changeable');
select is((select updated_by from public.polls where id = '00000000-0000-0000-0000-00000000b001'), tests.user_id('editor_a'), 'and records who wrote it');
select lives_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b001', 'Yes', 0), (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b001', 'No', 1)$$, 'and its answers in order');
select tests.as_user('owner_a', 'aal2');
select lives_ok($$update public.polls set question = 'New poll?' where id = '00000000-0000-0000-0000-00000000b001'$$, 'an owner edits it');
select tests.as_user('editor_a', 'aal1');
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'No AAL2')$$, '42501', null, 'an editor without AAL2 cannot write');
select tests.as_user('viewer_a', 'aal2');
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'Viewer poll')$$, '42501', null, 'a viewer cannot create a poll');
select is(tests.rows_affected($$update public.polls set question = 'Changed' where id = '00000000-0000-0000-0000-00000000a001'$$), 0, 'or change one');
select is(tests.rows_affected($$delete from public.polls where id = '00000000-0000-0000-0000-00000000a001'$$), 0, 'or delete one');
select throws_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000a002', 'X')$$, '42501', null, 'or add an answer');
select tests.as_user('attendee_a', 'aal1');
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'Attendee poll')$$, '42501', null, 'an attendee cannot create a poll');
select is(tests.rows_affected($$update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-00000000a001'$$), 0, 'or end one');
select tests.as_user('speaker_a', 'aal1');
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'Speaker poll')$$, '42501', null, 'nor a speaker');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'Foreign poll')$$, '42501', null, 'an organiser of another organisation cannot write to this event');
select is(tests.rows_affected($$update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-00000000a001'$$), 0, 'or change its polls');
select tests.as_anon();
select throws_ok($$insert into public.polls (organisation_id, event_id, question) values (tests.org_id('a'), tests.event_id('a1'), 'Anon poll')$$, '42501', null, 'an anonymous caller cannot write');

-- ----------------------------------------------------------------- the session link
select tests.as_postgres();
select lives_ok($$update public.polls set session_id = '00000000-0000-0000-0000-0000000e0001' where id = '00000000-0000-0000-0000-00000000a001'$$, 'a poll links to a session of its event');
select throws_ok($$update public.polls set session_id = '00000000-0000-0000-0000-0000000e0003' where id = '00000000-0000-0000-0000-00000000a001'$$, '23503', null, 'but not to a session of another event');
select lives_ok($$delete from public.sessions where id = '00000000-0000-0000-0000-0000000e0001'$$, 'deleting the session');
select is((select session_id from public.polls where id = '00000000-0000-0000-0000-00000000a001'), null, 'unlinks the poll');
select is((select event_id from public.polls where id = '00000000-0000-0000-0000-00000000a001'), tests.event_id('a1'), 'and leaves it in its event');

-- ----------------------------------------------------------------- states: any to any
select tests.as_user('editor_a', 'aal2');
create temp table first_publish (at timestamptz);
grant all on first_publish to authenticated;
select is((select published_at from public.polls where id = '00000000-0000-0000-0000-00000000b001'), null, 'a draft has no publish time');
select lives_ok($$update public.polls set status = 'published' where id = '00000000-0000-0000-0000-00000000b001'$$, 'an editor publishes a draft with two answers');
insert into first_publish select published_at from public.polls where id = '00000000-0000-0000-0000-00000000b001';
select isnt((select at from first_publish), null, 'which records the first publish time');
select lives_ok($$update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-00000000b001'$$, 'published to ended');
select lives_ok($$update public.polls set status = 'published' where id = '00000000-0000-0000-0000-00000000b001'$$, 'ended back to published (reopen)');
select is((select published_at from public.polls where id = '00000000-0000-0000-0000-00000000b001'), (select at from first_publish), 'which keeps the first publish time');
select lives_ok($$update public.polls set status = 'draft' where id = '00000000-0000-0000-0000-00000000b001'$$, 'published back to draft');
select lives_ok($$update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-00000000b001'$$, 'draft straight to archived');
select lives_ok($$update public.polls set status = 'published' where id = '00000000-0000-0000-0000-00000000b001'$$, 'archived to published');
select lives_ok($$update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-00000000b001'$$, 'and to ended');
select lives_ok($$update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-00000000b001'$$, 'ended to archived');
select lives_ok($$update public.polls set published_at = '2001-01-01', status = 'draft' where id = '00000000-0000-0000-0000-00000000b001'$$, 'a client may send a publish time');
select is((select published_at from public.polls where id = '00000000-0000-0000-0000-00000000b001'), (select at from first_publish), 'but it is ignored');
-- a poll that never had two answers
insert into public.polls (id, organisation_id, event_id, question) values ('00000000-0000-0000-0000-00000000b002', tests.org_id('a'), tests.event_id('a1'), 'Thin poll');
insert into public.poll_options (organisation_id, event_id, poll_id, label) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b002', 'Only');
select throws_ok($$update public.polls set status = 'published' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'a poll with one answer cannot be published');
select throws_ok($$update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'ended');
select throws_ok($$update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'or archived');
select throws_ok($$insert into public.polls (organisation_id, event_id, question, status) values (tests.org_id('a'), tests.event_id('a1'), 'Born published', 'published')$$, '23514', null, 'a poll cannot be created already published (it has no answers)');
select is((select status from public.polls where id = '00000000-0000-0000-0000-00000000b002'), 'draft', 'it stays a draft');

-- ----------------------------------------------------------------- the answers are frozen after the first publish
select throws_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b001', 'Maybe')$$, '23514', null, 'an answer cannot be added to a poll that has been published, even back in draft');
select throws_ok($$delete from public.poll_options where poll_id = '00000000-0000-0000-0000-00000000b001' and label = 'No'$$, '23514', null, 'or removed');
select throws_ok($$update public.poll_options set sort_order = 5 where poll_id = '00000000-0000-0000-0000-00000000b001' and label = 'No'$$, '23514', null, 'or reordered');
select lives_ok($$update public.poll_options set label = 'Nope' where poll_id = '00000000-0000-0000-0000-00000000b001' and label = 'No'$$, 'but its wording can be corrected');
select throws_ok($$update public.poll_options set poll_id = '00000000-0000-0000-0000-00000000b002' where label = 'Yes' and poll_id = '00000000-0000-0000-0000-00000000b001'$$, '23514', null, 'an answer cannot move to another poll');
select lives_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b002', 'Second', 1)$$, 'a poll never published still takes answers');
select lives_ok($$update public.poll_options set sort_order = 3 where poll_id = '00000000-0000-0000-0000-00000000b002' and label = 'Second'$$, 'and reorders them');
select lives_ok($$delete from public.poll_options where poll_id = '00000000-0000-0000-0000-00000000b002' and label = 'Second'$$, 'and removes them');
select tests.as_postgres();
select throws_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label) values (tests.org_id('a'), tests.event_id('a2'), '00000000-0000-0000-0000-00000000b002', 'Wrong event')$$, '23503', null, 'an answer must name its poll''s event');
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order) select tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b002', 'X' || n, n + 1 from generate_series(1, 19) n$$, 'a poll takes 20 answers');
select throws_ok($$insert into public.poll_options (organisation_id, event_id, poll_id, label) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000b002', 'One too many')$$, '23514', null, 'but not 21');

-- ----------------------------------------------------------------- field checks
select throws_ok($$update public.polls set question = '  ' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'a blank question is refused');
select throws_ok($$update public.polls set question = repeat('q', 301) where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'and one above 300 characters');
select lives_ok($$update public.polls set question = repeat('q', 300) where id = '00000000-0000-0000-0000-00000000b002'$$, 'but 300 is fine');
select throws_ok($$update public.poll_options set label = ' ' where poll_id = '00000000-0000-0000-0000-00000000b002' and label = 'Only'$$, '23514', null, 'a blank answer is refused');
select throws_ok($$update public.poll_options set label = repeat('x', 201) where poll_id = '00000000-0000-0000-0000-00000000b002' and label = 'Only'$$, '23514', null, 'and one above 200 characters');
select throws_ok($$update public.polls set status = 'completed' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'an unknown state is refused');
select throws_ok($$update public.polls set results_visibility = 'sometimes' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'and an unknown results rule');
select throws_ok($$update public.polls set start_at = '2030-01-01', end_at = '2029-01-01' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'an end before the start is refused');
select throws_ok($$update public.polls set start_at = '2030-01-01', end_at = '2030-01-01' where id = '00000000-0000-0000-0000-00000000b002'$$, '23514', null, 'and an end equal to it');
select lives_ok($$update public.polls set end_at = '2030-01-01', start_at = null where id = '00000000-0000-0000-0000-00000000b002'$$, 'an end time alone is fine');

-- ----------------------------------------------------------------- deleting
select tests.as_user('editor_a', 'aal2');
select lives_ok($$delete from public.polls where id = '00000000-0000-0000-0000-00000000b001'$$, 'an editor deletes a poll that has been published');
select is((select count(*)::int from public.poll_options where poll_id = '00000000-0000-0000-0000-00000000b001'), 0, 'its answers go with it, though they are frozen');
select tests.as_postgres();
select lives_ok($$delete from public.polls where id = '00000000-0000-0000-0000-00000000b006'$$, 'the same for a poll of another organisation (cascade sanity)');

select * from finish();
rollback;
