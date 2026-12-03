-- specs/identity/email-verification/spec.md: challenge data is not accessible to clients,
-- and open challenges are voided when an address changes.
begin;
select plan(18);
select tests.build_fixture();

insert into public.user_emails (user_id, email) values
  (tests.user_id('attendee_a'), 'pending@example.test'),
  (tests.user_id('attendee_a'), 'other@example.test');
insert into public.email_verification_challenges (id, user_id, email, code_hash, expires_at) values
  ('00000000-0000-0000-0000-00000000c001', tests.user_id('attendee_a'), 'pending@example.test', 'hash1', now() + interval '10 minutes'),
  ('00000000-0000-0000-0000-00000000c002', tests.user_id('attendee_a'), 'other@example.test',   'hash2', now() + interval '10 minutes'),
  ('00000000-0000-0000-0000-00000000c003', tests.user_id('speaker_a'),  'speaker@example.test', 'hash3', now() + interval '10 minutes');

-- ------------------------------------------------------------- clients are locked out
select tests.as_user('attendee_a');
select is((select count(*)::int from public.email_verification_challenges), 0, 'a user cannot read their own challenges');
select throws_ok(format($$insert into public.email_verification_challenges (user_id, email, code_hash, expires_at)
  values (%L, 'forged@example.test', 'x', now() + interval '1 day')$$, tests.user_id('attendee_a')), '42501', null,
  'a user cannot forge a challenge');
select is(tests.rows_affected($$update public.email_verification_challenges set attempts = 0, consumed_at = null, expires_at = now() + interval '1 day'$$), 0,
  'a user cannot update a challenge');
select is(tests.rows_affected($$delete from public.email_verification_challenges$$), 0, 'a user cannot delete a challenge');

select tests.as_user('speaker_a');
select is((select count(*)::int from public.email_verification_challenges), 0, 'a co-attendee of the same event cannot read challenges');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.email_verification_challenges), 0, 'an organiser of the event cannot read challenges');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.email_verification_challenges), 0, 'an organiser of another organisation cannot read challenges');
select tests.as_anon();
select is((select count(*)::int from public.email_verification_challenges), 0, 'anonymous cannot read challenges');
select throws_ok($$insert into public.email_verification_challenges (user_id, email, code_hash, expires_at)
  values ('00000000-0000-0000-0000-0000000000a4', 'x@example.test', 'x', now())$$, '42501', null, 'anonymous cannot insert a challenge');

-- ------------------------------------------------------------------- table constraints
select tests.as_postgres();
select throws_ok($$update public.email_verification_challenges set attempts = 6 where id = '00000000-0000-0000-0000-00000000c001'$$, '23514', null,
  'attempts cannot exceed five');
select throws_ok($$update public.email_verification_challenges set attempts = -1 where id = '00000000-0000-0000-0000-00000000c001'$$, '23514', null,
  'attempts cannot be negative');
select throws_ok(format($$insert into public.email_verification_challenges (user_id, email, code_hash, expires_at)
  values (%L, 'Mixed@Example.test', 'x', now())$$, tests.user_id('attendee_a')), '23514', null, 'the address must be stored lower case');

-- --------------------------------------------------------------- voiding on address change
update public.user_emails set email = 'renamed@example.test' where email = 'pending@example.test';
select ok((select voided_at is not null from public.email_verification_challenges where id = '00000000-0000-0000-0000-00000000c001'),
  'editing an address voids its open challenge');
select ok((select voided_at is null from public.email_verification_challenges where id = '00000000-0000-0000-0000-00000000c002'),
  'editing one address leaves other addresses'' challenges open');

update public.user_emails set email = 'pending@example.test' where email = 'renamed@example.test';
select ok((select voided_at is not null from public.email_verification_challenges where id = '00000000-0000-0000-0000-00000000c001'),
  'editing back to the original address does not revive the old challenge');

delete from public.user_emails where email = 'other@example.test' and user_id = tests.user_id('attendee_a');
select ok((select voided_at is not null from public.email_verification_challenges where id = '00000000-0000-0000-0000-00000000c002'),
  'removing an address voids its open challenge');

insert into public.user_emails (user_id, email) values (tests.user_id('attendee_a'), 'done@example.test');
insert into public.email_verification_challenges (id, user_id, email, code_hash, expires_at, consumed_at) values
  ('00000000-0000-0000-0000-00000000c004', tests.user_id('attendee_a'), 'done@example.test', 'hash4', now() + interval '10 minutes', now());
update public.user_emails set email = 'done2@example.test' where email = 'done@example.test';
select ok((select voided_at is null from public.email_verification_challenges where id = '00000000-0000-0000-0000-00000000c004'),
  'an already consumed challenge is left as it is');

-- ------------------------------------------------------------------------- cleanup
delete from auth.users where id = tests.user_id('attendee_a');
select is((select count(*)::int from public.email_verification_challenges where user_id = tests.user_id('attendee_a')), 0,
  'deleting an account removes its challenges');

select * from finish();
rollback;
