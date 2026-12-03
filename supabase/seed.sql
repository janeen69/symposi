-- Local development data only. Applied by `supabase db reset`.
-- The default attendee types are added automatically by the organisations insert trigger.
insert into public.organisations (id, slug, name)
values ('00000000-0000-0000-0000-00000000d000', 'demo-org', 'Demo Organisation');

insert into public.events (id, organisation_id, slug, name, status, start_date, end_date, timezone)
values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d000',
   'spring-summit', 'Spring Summit', 'live', '2027-04-12', '2027-04-14', 'Europe/London'),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000d000',
   'autumn-forum', 'Autumn Forum', 'draft', '2027-10-04', '2027-10-05', 'America/New_York');
