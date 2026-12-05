-- specs/dev-tooling/local-dev-login: the seeded demo accounts. The seed gives the demo organiser one verified TOTP
-- factor with a fixed secret and links both demo memberships. Reads the seed rows, so it needs `supabase db reset`.
begin;
select plan(7);

select is((select count(*)::int from auth.users where email in ('demo-attendee@example.test', 'demo-organiser@example.test')), 2,
  'both demo accounts exist');
select is((select count(*)::int from auth.mfa_factors f join auth.users u on u.id = f.user_id
           where u.email = 'demo-organiser@example.test' and f.factor_type = 'totp' and f.status = 'verified'), 1,
  'the demo organiser has exactly one verified TOTP factor');
select is((select f.secret from auth.mfa_factors f join auth.users u on u.id = f.user_id where u.email = 'demo-organiser@example.test'),
  'JBSWY3DPEHPK3PXP', 'the factor holds the documented dev secret');
select is((select count(*)::int from auth.mfa_factors f join auth.users u on u.id = f.user_id where u.email = 'demo-attendee@example.test'), 0,
  'the demo attendee has no factor');
select is((select count(*)::int from public.event_memberships m join auth.users u on u.id = m.user_id
           where u.email = 'demo-organiser@example.test' and m.roles = array['organiser_owner']::text[]), 1,
  'the demo organiser membership is linked');
select is((select count(*)::int from public.event_memberships m join auth.users u on u.id = m.user_id
           where u.email = 'demo-attendee@example.test' and m.roles = array['attendee']::text[]), 1,
  'the demo attendee membership is linked');
select is((select count(*)::int from public.event_memberships where email in ('demo-attendee@example.test', 'demo-organiser@example.test') and user_id is null), 0,
  'no demo membership is left unlinked');

select * from finish();
rollback;
