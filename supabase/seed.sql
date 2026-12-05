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

-- Demo schedule for Spring Summit (times are Europe/London). One draft session and one unpublished speaker
-- are included to show that attendees never see them.
insert into public.tracks (id, organisation_id, event_id, name, sort_order)
values
  ('00000000-0000-0000-0000-00000000d201', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Engineering', 0),
  ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Design', 1),
  ('00000000-0000-0000-0000-00000000d203', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Community', 2);

insert into public.session_types (id, organisation_id, event_id, name, sort_order)
values
  ('00000000-0000-0000-0000-00000000d211', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Keynote', 0),
  ('00000000-0000-0000-0000-00000000d212', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Talk', 1),
  ('00000000-0000-0000-0000-00000000d213', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Workshop', 2);

insert into public.rooms (id, organisation_id, event_id, name, venue_id, sort_order)
values
  ('00000000-0000-0000-0000-00000000d221', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Main Stage', '00000000-0000-0000-0000-00000000d121', 0),
  ('00000000-0000-0000-0000-00000000d222', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Studio 1', '00000000-0000-0000-0000-00000000d121', 1),
  ('00000000-0000-0000-0000-00000000d223', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Studio 2', '00000000-0000-0000-0000-00000000d121', 2);

insert into public.speakers (id, organisation_id, event_id, name, job_title, company, bio_md, is_published)
values
  ('00000000-0000-0000-0000-00000000d231', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Ada Lovelace', 'Analyst', 'Analytical Engines Ltd', 'Writes about **notes** and machines.', true),
  ('00000000-0000-0000-0000-00000000d232', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Grace Hopper', 'Rear Admiral', 'Compiler Co', 'Found the first *bug*.', true),
  ('00000000-0000-0000-0000-00000000d233', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Alan Turing', 'Researcher', 'Bletchley Labs', null, true),
  ('00000000-0000-0000-0000-00000000d234', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Katherine Johnson', 'Mathematician', null, 'Computed trajectories by hand.', true),
  ('00000000-0000-0000-0000-00000000d235', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Unannounced Guest', null, null, null, false);

insert into public.sessions (id, organisation_id, event_id, title, abstract_md, start_at, end_at, room_id, track_id, session_type_id, is_published)
values
  ('00000000-0000-0000-0000-00000000d241', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Opening keynote', 'Welcome to **Spring Summit**.', '2027-04-12 09:00+01', '2027-04-12 09:45+01', '00000000-0000-0000-0000-00000000d221', null, '00000000-0000-0000-0000-00000000d211', true),
  ('00000000-0000-0000-0000-00000000d242', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Building for the long term', 'How to design systems that last.', '2027-04-12 10:00+01', '2027-04-12 10:45+01', '00000000-0000-0000-0000-00000000d221', '00000000-0000-0000-0000-00000000d201', '00000000-0000-0000-0000-00000000d212', true),
  ('00000000-0000-0000-0000-00000000d243', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Design systems in practice', 'A hands-on look at tokens and components.', '2027-04-12 11:00+01', '2027-04-12 12:30+01', '00000000-0000-0000-0000-00000000d222', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d213', true),
  ('00000000-0000-0000-0000-00000000d244', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Lunch and networking', null, '2027-04-12 12:30+01', '2027-04-12 13:30+01', null, '00000000-0000-0000-0000-00000000d203', null, true),
  ('00000000-0000-0000-0000-00000000d245', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Offline-first apps', 'Why your app should work on the train.', '2027-04-12 14:00+01', '2027-04-12 14:45+01', '00000000-0000-0000-0000-00000000d222', '00000000-0000-0000-0000-00000000d201', '00000000-0000-0000-0000-00000000d212', true),
  ('00000000-0000-0000-0000-00000000d246', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Growing a community', 'Lessons from ten years of meetups.', '2027-04-13 09:30+01', '2027-04-13 10:15+01', '00000000-0000-0000-0000-00000000d223', '00000000-0000-0000-0000-00000000d203', '00000000-0000-0000-0000-00000000d212', true),
  ('00000000-0000-0000-0000-00000000d247', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Accessibility workshop', 'Audit a real screen together.', '2027-04-13 10:30+01', '2027-04-13 12:00+01', '00000000-0000-0000-0000-00000000d223', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d213', true),
  ('00000000-0000-0000-0000-00000000d248', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Closing keynote', 'Looking back, looking ahead.', '2027-04-13 16:00+01', '2027-04-13 16:45+01', '00000000-0000-0000-0000-00000000d221', null, '00000000-0000-0000-0000-00000000d211', true),
  ('00000000-0000-0000-0000-00000000d249', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'Draft: sponsor session', 'Not announced yet.', '2027-04-13 14:00+01', '2027-04-13 14:45+01', '00000000-0000-0000-0000-00000000d222', null, '00000000-0000-0000-0000-00000000d212', false);

insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order)
values
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d241', '00000000-0000-0000-0000-00000000d231', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d242', '00000000-0000-0000-0000-00000000d232', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d242', '00000000-0000-0000-0000-00000000d233', 1),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d243', '00000000-0000-0000-0000-00000000d231', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d245', '00000000-0000-0000-0000-00000000d234', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d246', '00000000-0000-0000-0000-00000000d232', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d247', '00000000-0000-0000-0000-00000000d233', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d248', '00000000-0000-0000-0000-00000000d231', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d248', '00000000-0000-0000-0000-00000000d234', 1),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d249', '00000000-0000-0000-0000-00000000d235', 0);

-- Polls: two published (one with results hidden from attendees, one live and linked to the opening keynote) and one draft.
-- Polls start as drafts so their answers can be added; the guard trigger freezes the answers from the first publish.
-- No start time: a published poll opens when it is published, so these are open as soon as the seed has run.
insert into public.polls (id, organisation_id, event_id, session_id, question, status, allow_vote_change, results_visibility)
values
  ('00000000-0000-0000-0000-00000000d301', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d241', 'How are you finding the summit so far?', 'draft', true, 'always'),
  ('00000000-0000-0000-0000-00000000d302', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', null, 'Which topic should we add next year?', 'draft', false, 'never'),
  ('00000000-0000-0000-0000-00000000d303', '00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', null, 'Which snack should we serve at the closing party?', 'draft', true, 'after_vote');
insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order)
values
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d301', 'Great', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d301', 'Good', 1),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d301', 'Could be better', 2),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d302', 'Security', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d302', 'Accessibility', 1),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d302', 'Data and AI', 2),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d302', 'Sustainability', 3),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d303', 'Pizza', 0),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000d303', 'Tacos', 1);
update public.polls set status = 'published' where id in ('00000000-0000-0000-0000-00000000d301', '00000000-0000-0000-0000-00000000d302');

-- Unlinked memberships: they grant nothing until someone signs in and verifies this email address.
insert into public.event_memberships (organisation_id, event_id, email, roles)
values
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'demo-attendee@example.test', array['attendee']),
  ('00000000-0000-0000-0000-00000000d000', '00000000-0000-0000-0000-00000000d001', 'demo-organiser@example.test', array['organiser_owner']);

-- Local development sign-in (change add-dev-login-helper). These are real Auth accounts for the two demo
-- addresses above, confirmed and with no password, so `npm run dev:login` and the apps' code sign-in work
-- on a fresh `db:reset`. Inserting them fires the usual auth.users trigger, which creates the profile and
-- the verified primary email and links the unlinked memberships above.
-- The organiser also gets a VERIFIED authenticator factor with the FIXED secret below, so MFA survives a
-- reset. The secret is public and valid only in a database that ran this seed; this file is never applied
-- to hosted environments. Add it to an authenticator app (any 6-digit TOTP, SHA-1, 30 s) as
-- JBSWY3DPEHPK3PXP. Keep it in step with DEV_TOTP_SECRET in scripts/dev-login.mjs.
insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000d0a1', 'authenticated', 'authenticated',
   'demo-attendee@example.test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000d0a2', 'authenticated', 'authenticated',
   'demo-organiser@example.test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000d0a1', '00000000-0000-0000-0000-00000000d0a1',
   '{"sub":"00000000-0000-0000-0000-00000000d0a1","email":"demo-attendee@example.test","email_verified":true}', 'email', now(), now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000d0a2', '00000000-0000-0000-0000-00000000d0a2',
   '{"sub":"00000000-0000-0000-0000-00000000d0a2","email":"demo-organiser@example.test","email_verified":true}', 'email', now(), now(), now());

insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000d0f2', '00000000-0000-0000-0000-00000000d0a2', 'Dev authenticator', 'totp', 'verified',
        'JBSWY3DPEHPK3PXP', now(), now());
