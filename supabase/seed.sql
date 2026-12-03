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

-- Demo content for the dev run-up apps (Spring Summit). Published rows are visible to attendees;
-- the last FAQ entry is deliberately hostile Markdown to prove it renders inert.
insert into public.faq_groups (id, organisation_id, event_id, title, sort_order, is_published)
values
  ('00000000-0000-0000-0000-00000000d101', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Getting there', 0, true),
  ('00000000-0000-0000-0000-00000000d102', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'On the day', 1, true);

insert into public.faq_entries (id, organisation_id, event_id, group_id, question, answer_md, sort_order, is_published)
values
  ('00000000-0000-0000-0000-00000000d111', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001',
   '00000000-0000-0000-0000-00000000d101', 'How do I get to the venue?',
   E'The venue is a **ten minute** walk from the station.\n\nSee the [venue website](https://example.com/venue) for a map.', 0, true),
  ('00000000-0000-0000-0000-00000000d112', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001',
   '00000000-0000-0000-0000-00000000d102', 'What should I bring?',
   E'- Your ticket\n- A *charged* phone\n- Something warm', 1, true),
  ('00000000-0000-0000-0000-00000000d113', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001',
   '00000000-0000-0000-0000-00000000d102', 'Is this safe? <script>window.__pwned = true</script>',
   E'<script>window.__pwned = true</script> <img src=x onerror="window.__pwned = true">\n\n[click me](javascript:window.__pwned=true) and **bold**', 2, true);

insert into public.venues (id, organisation_id, event_id, name, address, notes_md, sort_order, is_published)
values ('00000000-0000-0000-0000-00000000d121', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001',
  'The Grand Hall', E'1 Example Street\nLondon', 'Step-free access from the **east** entrance.', 0, true);

insert into public.info_pages (id, organisation_id, event_id, slug, title, body_md, sort_order, is_published)
values ('00000000-0000-0000-0000-00000000d131', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001',
  'wifi', 'Wi-Fi', E'Network: **summit**\n\nAsk at the desk for the password.', 0, true);

-- Unlinked memberships: they grant nothing until someone signs in and verifies this email address.
insert into public.event_memberships (organisation_id, event_id, email, roles)
values
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'demo-attendee@example.test', array['attendee']),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'demo-organiser@example.test', array['organiser_owner']);
