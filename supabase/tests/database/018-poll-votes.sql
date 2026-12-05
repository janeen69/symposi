-- specs/polls/event-polls: votes (one per person and poll, private to the author, accepted only while a poll is
-- published, open and not closed), cast_poll_vote, and poll_results (counts only, by the poll's rule).
begin;
select plan(83);
select tests.build_fixture();
select tests.as_postgres();
create function tests.opt(p_poll uuid, p_label text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.poll_options where poll_id = p_poll and label = p_label $$;
grant execute on function tests.opt(uuid, text) to anon, authenticated;

-- V1 always visible, no vote changes | V2 changes allowed, results after voting | V3 results after close | V4 never
-- V5 starts in 2999 | V6 end time passed | V7 ended | V8 draft | V9 archived | V10 another event | V11 another organisation
insert into public.polls (id, organisation_id, event_id, question, allow_vote_change, results_visibility, start_at, end_at) values
  ('00000000-0000-0000-0000-0000000f0001', tests.org_id('a'), tests.event_id('a1'), 'V1', false, 'always', null, null),
  ('00000000-0000-0000-0000-0000000f0002', tests.org_id('a'), tests.event_id('a1'), 'V2', true, 'after_vote', null, null),
  ('00000000-0000-0000-0000-0000000f0003', tests.org_id('a'), tests.event_id('a1'), 'V3', false, 'after_close', null, null),
  ('00000000-0000-0000-0000-0000000f0004', tests.org_id('a'), tests.event_id('a1'), 'V4', false, 'never', null, null),
  ('00000000-0000-0000-0000-0000000f0005', tests.org_id('a'), tests.event_id('a1'), 'V5', false, 'always', '2999-01-01', null),
  ('00000000-0000-0000-0000-0000000f0006', tests.org_id('a'), tests.event_id('a1'), 'V6', false, 'after_close', null, '2020-01-01'),
  ('00000000-0000-0000-0000-0000000f0007', tests.org_id('a'), tests.event_id('a1'), 'V7', false, 'after_close', null, null),
  ('00000000-0000-0000-0000-0000000f0008', tests.org_id('a'), tests.event_id('a1'), 'V8', false, 'always', null, null),
  ('00000000-0000-0000-0000-0000000f0009', tests.org_id('a'), tests.event_id('a1'), 'V9', false, 'always', null, null),
  ('00000000-0000-0000-0000-0000000f0010', tests.org_id('a'), tests.event_id('a2'), 'V10', false, 'always', null, null),
  ('00000000-0000-0000-0000-0000000f0011', tests.org_id('b'), tests.event_id('b1'), 'V11', false, 'always', null, null);
insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order)
  select p.organisation_id, p.event_id, p.id, o.label, o.n from public.polls p cross join (values ('A', 0), ('B', 1), ('C', 2)) as o(label, n)
  where p.organisation_id in (tests.org_id('a'), tests.org_id('b')); -- only the polls made here, not the seed's
update public.polls set status = 'published' where id::text ~ 'f000[1-7]$|f001[01]$';
update public.polls set status = 'ended' where id = '00000000-0000-0000-0000-0000000f0007';
update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-0000000f0009';

-- ----------------------------------------------------------------- casting a vote
select tests.as_user('attendee_a', 'aal1');
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'an attendee votes on an open poll');
select is((select option_id from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'), 'and the vote is stored for that answer');
select is((select user_id from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), tests.user_id('attendee_a'), 'as theirs');
select cmp_ok((select created_at from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), '>', '2020-01-01'::timestamptz, 'with the server''s time');
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'the same answer again succeeds (a double tap)');
select is((select count(*)::int from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), 1, 'and there is still one vote');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'B'))$$, 'P0001', 'poll_already_voted', 'a different answer is refused where votes cannot change');
select is((select option_id from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'), 'and the first vote stays');
-- a poll that allows changes
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0002', tests.opt('00000000-0000-0000-0000-0000000f0002', 'A'))$$, 'a vote on a poll that allows changes');
create temp table first_vote as select created_at from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0002';
grant select on first_vote to authenticated;
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0002', tests.opt('00000000-0000-0000-0000-0000000f0002', 'B'))$$, 'is replaced by a new answer');
select is((select option_id from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0002'), tests.opt('00000000-0000-0000-0000-0000000f0002', 'B'), 'which is stored');
select is((select created_at from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0002'), (select created_at from first_vote), 'the first time is kept');
select cmp_ok((select updated_at from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0002'), '>=', (select created_at from first_vote), 'and the update time moves');
-- refusals say why
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0005', tests.opt('00000000-0000-0000-0000-0000000f0005', 'A'))$$, 'P0001', 'poll_not_open', 'before the start: not open');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0006', tests.opt('00000000-0000-0000-0000-0000000f0006', 'A'))$$, 'P0001', 'poll_closed', 'after the end time: closed');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0007', tests.opt('00000000-0000-0000-0000-0000000f0007', 'A'))$$, 'P0001', 'poll_closed', 'on an ended poll: closed');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0008', tests.opt('00000000-0000-0000-0000-0000000f0008', 'A'))$$, 'P0001', 'poll_not_found', 'on a draft: not found');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0009', tests.opt('00000000-0000-0000-0000-0000000f0009', 'A'))$$, 'P0001', 'poll_not_found', 'on an archived poll: not found');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0010', tests.opt('00000000-0000-0000-0000-0000000f0010', 'A'))$$, 'P0001', 'poll_not_found', 'on a poll of another event: not found');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0003', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'P0001', 'poll_bad_option', 'an answer of another poll is refused');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0003', '00000000-0000-0000-0000-00000000ffff')$$, 'P0001', 'poll_bad_option', 'and so is an unknown one');
select is((select count(*)::int from public.poll_votes), 2, 'nothing was stored by the refusals');
select tests.as_user('speaker_a', 'aal1');
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'a speaker of the event votes too');
select tests.as_user('sponsor_lead_a', 'aal1');
select lives_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'B'))$$, 'so does another attendee');
select tests.as_user('viewer_a', 'aal2');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'P0001', 'poll_not_found', 'an organiser who is not a member of the event cannot vote');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'P0001', 'poll_not_found', 'nor can an organiser of another organisation');
select tests.as_user('attendee_b', 'aal1');
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, 'P0001', 'poll_not_found', 'nor an attendee of another organisation');
select tests.as_anon();
select throws_ok($$select public.cast_poll_vote('00000000-0000-0000-0000-0000000f0001', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, '42501', null, 'nor an anonymous caller');

-- ----------------------------------------------------------------- the table is a second line of defence
select tests.as_user('attendee_a', 'aal1');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0005', tests.opt('00000000-0000-0000-0000-0000000f0005', 'A'))$$, '42501', null, 'a direct insert before the start is refused');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0007', tests.opt('00000000-0000-0000-0000-0000000f0007', 'A'))$$, '42501', null, 'on an ended poll');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0006', tests.opt('00000000-0000-0000-0000-0000000f0006', 'A'))$$, '42501', null, 'after the end time');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0008', tests.opt('00000000-0000-0000-0000-0000000f0008', 'A'))$$, '42501', null, 'on a draft');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0009', tests.opt('00000000-0000-0000-0000-0000000f0009', 'A'))$$, '42501', null, 'or an archived poll');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, user_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000f0004', tests.opt('00000000-0000-0000-0000-0000000f0004', 'A'))$$, '42501', null, 'nobody votes as someone else');
select throws_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0004', tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'))$$, '23503', null, 'an answer of another poll is refused by the key');
select lives_ok($$insert into public.poll_votes (organisation_id, event_id, poll_id, option_id, created_at, updated_at) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0004', tests.opt('00000000-0000-0000-0000-0000000f0004', 'A'), '2001-01-01', '2001-01-01')$$, 'a direct insert on an open poll works');
select cmp_ok((select created_at from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0004'), '>', '2020-01-01'::timestamptz, 'with the server''s time, not the one sent');
select throws_ok($$update public.poll_votes set option_id = tests.opt('00000000-0000-0000-0000-0000000f0001', 'C') where poll_id = '00000000-0000-0000-0000-0000000f0001'$$, '42501', null, 'a direct update where votes cannot change is refused');
select is(tests.rows_affected($$update public.poll_votes set option_id = tests.opt('00000000-0000-0000-0000-0000000f0002', 'C') where poll_id = '00000000-0000-0000-0000-0000000f0002'$$), 1, 'and where they can, it works');
select throws_ok($$update public.poll_votes set poll_id = '00000000-0000-0000-0000-0000000f0004', option_id = tests.opt('00000000-0000-0000-0000-0000000f0004', 'A') where poll_id = '00000000-0000-0000-0000-0000000f0002'$$, '42501', null, 'a vote cannot move to another poll');
select is(tests.rows_affected($$delete from public.poll_votes$$), 0, 'nobody deletes votes directly (no delete policy)');
-- a vote that exists when the poll ends cannot change any more
select tests.as_postgres();
insert into public.poll_votes (organisation_id, event_id, user_id, poll_id, option_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a'), '00000000-0000-0000-0000-0000000f0007', tests.opt('00000000-0000-0000-0000-0000000f0007', 'A'));
update public.polls set allow_vote_change = true where id = '00000000-0000-0000-0000-0000000f0007';
select tests.as_user('attendee_a', 'aal1');
select throws_ok($$update public.poll_votes set option_id = tests.opt('00000000-0000-0000-0000-0000000f0007', 'B') where poll_id = '00000000-0000-0000-0000-0000000f0007'$$, '42501', null, 'a vote on an ended poll cannot be changed, even where changes are allowed');

-- ----------------------------------------------------------------- votes are private to the author
select is((select count(*)::int from public.poll_votes where user_id = tests.user_id('attendee_a')), 4, 'an author reads their own votes');
select is((select count(*)::int from public.poll_votes where user_id <> tests.user_id('attendee_a')), 0, 'and no one else''s');
select tests.as_user('sponsor_lead_a', 'aal1');
select is((select count(*)::int from public.poll_votes), 1, 'another attendee reads only their own');
select tests.as_user('speaker_a', 'aal1');
select is((select count(*)::int from public.poll_votes), 1, 'a speaker reads only their own');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.poll_votes), 0, 'an organiser owner at AAL2 reads no votes');
select tests.as_user('editor_a', 'aal2');
select is((select count(*)::int from public.poll_votes), 0, 'nor an editor');
select tests.as_user('viewer_a', 'aal2');
select is((select count(*)::int from public.poll_votes), 0, 'nor a viewer');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.poll_votes), 0, 'nor an organiser of another organisation');
select tests.as_anon();
select is((select count(*)::int from public.poll_votes), 0, 'nor an anonymous caller');

-- ----------------------------------------------------------------- totals: the poll's rule
select tests.as_user('attendee_b', 'aal1');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0001')$$, 'P0001', 'poll_not_found', 'an outsider gets no totals');
select tests.as_user('attendee_a', 'aal1');
select is((select count(*)::int from public.poll_results('00000000-0000-0000-0000-0000000f0001')), 3, 'always: every answer has a row');
select is((select array_agg(votes order by option_id = tests.opt('00000000-0000-0000-0000-0000000f0001', 'A') desc, option_id = tests.opt('00000000-0000-0000-0000-0000000f0001', 'B') desc) from public.poll_results('00000000-0000-0000-0000-0000000f0001')), array[2::bigint, 1, 0], 'with the counts (A two, B one) and zero for the answer nobody chose');
select is((select array_agg(o.label order by r.ordinality) from public.poll_results('00000000-0000-0000-0000-0000000f0001') with ordinality as r(option_id, votes, ordinality) join public.poll_options o on o.id = r.option_id), array['A', 'B', 'C'], 'in the organiser''s order');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0004')$$, 'P0001', 'poll_results_hidden', 'never: hidden even from someone who voted');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0003')$$, 'P0001', 'poll_results_hidden', 'after close: hidden while the poll is open');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0002')$$, 'after vote: shown to someone who voted');
select tests.as_user('sponsor_lead_a', 'aal1');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0002')$$, 'P0001', 'poll_results_hidden', 'and hidden from someone who did not');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0006')$$, 'after close: shown once the end time has passed');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0007')$$, 'and once the poll is ended');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0008')$$, 'P0001', 'poll_not_found', 'a draft has no totals for an attendee');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0009')$$, 'P0001', 'poll_not_found', 'nor has an archived poll');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0010')$$, 'P0001', 'poll_not_found', 'nor a poll of another event');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.poll_results('00000000-0000-0000-0000-0000000f0004')), 3, 'an organiser gets the totals of a poll whose rule is never');
select is((select sum(votes)::int from public.poll_results('00000000-0000-0000-0000-0000000f0004')), 1, 'which count the one vote');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0008')$$, 'of a draft');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0009')$$, 'and of an archived poll');
select tests.as_user('viewer_a', 'aal2');
select lives_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0004')$$, 'a viewer too');
select tests.as_user('viewer_a', 'aal1');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0004')$$, 'P0001', 'poll_not_found', 'but not without AAL2');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0004')$$, 'P0001', 'poll_not_found', 'an organiser of another organisation gets nothing');
select tests.as_anon();
select throws_ok($$select * from public.poll_results('00000000-0000-0000-0000-0000000f0004')$$, '42501', null, 'nor an anonymous caller');
select tests.as_user('attendee_a', 'aal1');
select is((select count(*)::int from public.poll_results('00000000-0000-0000-0000-0000000f0001') where votes is null), 0, 'the totals are counts only');

-- ----------------------------------------------------------------- cascades
select tests.as_postgres();
select lives_ok($$delete from public.polls where id = '00000000-0000-0000-0000-0000000f0002'$$, 'deleting a poll');
select is((select count(*)::int from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0002'), 0, 'deletes its votes');
select lives_ok($$delete from auth.users where id = tests.user_id('speaker_a')$$, 'deleting an account');
select is((select count(*)::int from public.poll_votes where user_id = tests.user_id('speaker_a')), 0, 'deletes the person''s votes');
select is((select count(*)::int from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), 2, 'and leaves the others');
select lives_ok($$update public.polls set status = 'draft' where id = '00000000-0000-0000-0000-0000000f0001'$$, 'moving a poll back to draft');
select is((select count(*)::int from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), 2, 'keeps its votes');
select lives_ok($$update public.polls set status = 'archived' where id = '00000000-0000-0000-0000-0000000f0001'$$, 'and so does archiving');
select lives_ok($$update public.polls set status = 'published' where id = '00000000-0000-0000-0000-0000000f0001'$$, 'a poll published again');
select tests.as_user('attendee_a', 'aal1');
select is((select option_id from public.poll_votes where poll_id = '00000000-0000-0000-0000-0000000f0001'), tests.opt('00000000-0000-0000-0000-0000000f0001', 'A'), 'shows the author their earlier vote');

select * from finish();
rollback;
