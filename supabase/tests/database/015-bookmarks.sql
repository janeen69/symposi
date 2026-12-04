-- specs/schedule/bookmarks: a bookmark is private to its owner, event-scoped, and only for visible sessions.
begin;
select plan(38);
select tests.build_fixture();
select tests.as_postgres();
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-0000000f0001', tests.org_id('a'), tests.event_id('a1'), 'Keynote', '2027-05-01 09:00+00', '2027-05-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000f0002', tests.org_id('a'), tests.event_id('a1'), 'Draft session', '2027-05-01 11:00+00', '2027-05-01 12:00+00', false),
  ('00000000-0000-0000-0000-0000000f0003', tests.org_id('a'), tests.event_id('a2'), 'Sibling session', '2027-06-01 09:00+00', '2027-06-01 10:00+00', true),
  ('00000000-0000-0000-0000-0000000f0004', tests.org_id('b'), tests.event_id('b1'), 'Other org session', '2027-05-01 09:00+00', '2027-05-01 10:00+00', true);

-- ----------------------------------------------------------------- the owner adds and removes
select tests.as_user('attendee_a', 'aal1');
select lives_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, 'an attendee bookmarks a published session of their event (user_id defaults to the caller)');
select is((select count(*)::int from public.bookmarks), 1, 'and reads it back');
select is((select user_id from public.bookmarks), tests.user_id('attendee_a'), 'the row belongs to the caller');
select lives_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001') on conflict do nothing$$, 'adding the same bookmark again is harmless');
select is((select count(*)::int from public.bookmarks), 1, 'and there is still one');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, '23505', null, 'a plain duplicate insert is refused by the key');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0002')$$, '42501', null, 'a draft session cannot be bookmarked');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-000000ffffff')$$, '42501', null, 'an unknown session cannot be bookmarked');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a2'), '00000000-0000-0000-0000-0000000f0003')$$, '42501', null, 'a session of an event the person does not belong to cannot be bookmarked');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a2'), '00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'a bookmark cannot carry another event than its session');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, user_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'nobody can add a bookmark for someone else');
select is(tests.rows_affected($$update public.bookmarks set created_at = now()$$), 0, 'a bookmark cannot be changed (no update policy)');

-- ----------------------------------------------------------------- nobody else reads it
select tests.as_user('speaker_a', 'aal1');
select is((select count(*)::int from public.bookmarks), 0, 'another member of the event sees none of it');
select lives_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, 'and has their own bookmark of the same session');
select is((select count(*)::int from public.bookmarks), 1, 'which is the only one they see');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.bookmarks), 0, 'an organiser owner sees no attendee bookmarks');
select lives_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, 'an organiser may bookmark like anyone');
select is((select count(*)::int from public.bookmarks), 1, 'and sees only their own');
select tests.as_user('editor_a', 'aal2');
select is((select count(*)::int from public.bookmarks), 0, 'an organiser editor sees none');
select tests.as_user('viewer_a', 'aal2');
select is((select count(*)::int from public.bookmarks), 0, 'an organiser viewer sees none');
select tests.as_user('owner_a2', 'aal2');
select is((select count(*)::int from public.bookmarks), 0, 'an organiser of the other event of the organisation sees none');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.bookmarks), 0, 'an organiser of another organisation sees none');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'and cannot bookmark in this event');
select tests.as_user('attendee_b', 'aal1');
select is((select count(*)::int from public.bookmarks), 0, 'an attendee of another organisation sees none');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'and cannot bookmark in this event');
select tests.as_anon();
select is((select count(*)::int from public.bookmarks), 0, 'an anonymous caller reads nothing');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, user_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a'), '00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'or write');

-- ----------------------------------------------------------------- removing
select tests.as_user('attendee_b', 'aal1');
select is(tests.rows_affected($$delete from public.bookmarks$$), 0, 'a stranger deletes nothing');
select tests.as_user('speaker_a', 'aal1');
select is(tests.rows_affected($$delete from public.bookmarks where session_id = '00000000-0000-0000-0000-0000000f0001'$$), 1, 'a person removes only their own bookmark');
select is(tests.rows_affected($$delete from public.bookmarks where session_id = '00000000-0000-0000-0000-0000000f0001'$$), 0, 'removing it again affects nothing and is not an error');
select tests.as_postgres();
select is((select count(*)::int from public.bookmarks), 2, 'the other bookmarks are untouched');

-- ----------------------------------------------------------------- the row follows its session, event and owner
update public.sessions set is_published = false where id = '00000000-0000-0000-0000-0000000f0001';
select is((select count(*)::int from public.bookmarks), 2, 'unpublishing a session keeps its bookmarks');
update public.sessions set is_published = true where id = '00000000-0000-0000-0000-0000000f0001';
select is((select count(*)::int from public.bookmarks), 2, 'and publishing it again brings them back as they were');
select is((select count(*)::int from public.bookmarks where created_at is not null and organisation_id = tests.org_id('a') and event_id = tests.event_id('a1')), 2, 'each carries its organisation and event');
delete from public.sessions where id = '00000000-0000-0000-0000-0000000f0001';
select is((select count(*)::int from public.bookmarks), 0, 'deleting a session deletes its bookmarks');
insert into public.sessions (id, organisation_id, event_id, title, start_at, end_at, is_published) values
  ('00000000-0000-0000-0000-0000000f0005', tests.org_id('a'), tests.event_id('a1'), 'Again', '2027-05-02 09:00+00', '2027-05-02 10:00+00', true);
insert into public.bookmarks (organisation_id, event_id, user_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a'), '00000000-0000-0000-0000-0000000f0005');
select throws_ok($$insert into public.bookmarks (organisation_id, event_id, user_id, session_id) values (tests.org_id('a'), tests.event_id('a2'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000f0005')$$, '23503', null, 'the database itself refuses a session of another event');
delete from auth.users where id = tests.user_id('attendee_a');
select is((select count(*)::int from public.bookmarks), 0, 'deleting an account deletes its bookmarks');
insert into public.bookmarks (organisation_id, event_id, user_id, session_id) values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), '00000000-0000-0000-0000-0000000f0005');
delete from public.events where id = tests.event_id('a1');
select is((select count(*)::int from public.bookmarks), 0, 'deleting an event deletes its bookmarks');

select * from finish();
rollback;
