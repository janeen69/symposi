-- specs/content/faq, venues and info-pages: rules specific to each content type.
begin;
select plan(53);
select tests.build_fixture();
insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (tests.org_id('a'), tests.event_id('a2'), tests.user_id('owner_a'), array['organiser_owner']);

-- ======================================================================== FAQ groups
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.faq_groups (organisation_id, event_id, title) values (tests.org_id('a'), tests.event_id('a1'), 'In-Person')$$, 'an editor creates a group');
select tests.as_postgres();
select is((select is_published from public.faq_groups where event_id = tests.event_id('a1') and title = 'In-Person'), false, 'a new group is unpublished');
select throws_ok($$insert into public.faq_groups (organisation_id, event_id, title) values (tests.org_id('a'), tests.event_id('a1'), 'in-person ')$$, '23505', null, 'a group title that differs only by case and trailing space is rejected');
select throws_ok($$insert into public.faq_groups (organisation_id, event_id, title) values (tests.org_id('a'), tests.event_id('a1'), E'  IN-PERSON\t')$$, '23505', null, 'surrounding whitespace of any kind is ignored for uniqueness');
select lives_ok($$insert into public.faq_groups (organisation_id, event_id, title) values (tests.org_id('a'), tests.event_id('a2'), 'In-Person')$$, 'the same title is fine in another event');
select lives_ok($$insert into public.faq_groups (organisation_id, event_id, title) values (tests.org_id('a'), tests.event_id('a1'), 'In-Person Parking')$$, 'a title that merely contains another is fine');

-- ======================================================================= FAQ entries
select tests.as_postgres();
insert into public.faq_groups (id, organisation_id, event_id, title, is_published) values
  ('00000000-0000-0000-0000-00000000f001', tests.org_id('a'), tests.event_id('a1'), 'General', true),
  ('00000000-0000-0000-0000-00000000f002', tests.org_id('a'), tests.event_id('a1'), 'Virtual', true),
  ('00000000-0000-0000-0000-00000000f003', tests.org_id('a'), tests.event_id('a2'), 'Other event group', true);

select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.faq_entries (id, organisation_id, event_id, group_id, question, answer_md) values
  ('00000000-0000-0000-0000-00000000e001', tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000f001', 'Where do I park?', 'Use **lot B**.')$$, 'an editor creates an entry in a group of their event');
select tests.as_postgres();
select is((select is_published from public.faq_entries where id = '00000000-0000-0000-0000-00000000e001'), false, 'a new entry is unpublished');
select throws_ok($$insert into public.faq_entries (organisation_id, event_id, group_id, question, answer_md) values
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000f003', 'Q', 'A')$$, '23503', null, 'an entry cannot reference a group of another event');

-- moving
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.faq_entries set group_id = '00000000-0000-0000-0000-00000000f002' where id = '00000000-0000-0000-0000-00000000e001'$$), 1, 'an editor moves an entry to another group of the same event');
select tests.as_postgres();
select is((select group_id from public.faq_entries where id = '00000000-0000-0000-0000-00000000e001'), '00000000-0000-0000-0000-00000000f002'::uuid, 'the entry belongs to the new group');
select tests.as_user('owner_a', 'aal2');
select throws_ok($$update public.faq_entries set group_id = '00000000-0000-0000-0000-00000000f003' where id = '00000000-0000-0000-0000-00000000e001'$$, '23503', null, 'an owner of two events cannot move an entry to a group of the other event');
select tests.as_postgres();
select is((select group_id from public.faq_entries where id = '00000000-0000-0000-0000-00000000e001'), '00000000-0000-0000-0000-00000000f002'::uuid, 'and the entry stayed where it was');

-- visibility needs entry AND group
insert into public.faq_entries (id, organisation_id, event_id, group_id, question, answer_md, is_published) values
  ('00000000-0000-0000-0000-00000000e002', tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000f001', 'Published question', 'A', true),
  ('00000000-0000-0000-0000-00000000e003', tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000f001', 'Draft question', 'A', false);
update public.faq_entries set is_published = true where id = '00000000-0000-0000-0000-00000000e001';
update public.faq_groups set is_published = false where id = '00000000-0000-0000-0000-00000000f001';
select tests.as_user('attendee_a');
select is((select count(*)::int from public.faq_entries where id = '00000000-0000-0000-0000-00000000e002'), 0, 'a published entry in an unpublished group is hidden from attendees');
select is((select count(*)::int from public.faq_groups where id = '00000000-0000-0000-0000-00000000f001'), 0, 'and so is the unpublished group');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.faq_entries where id in ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000e003')), 2, 'an organiser sees every entry regardless');
select tests.as_postgres();
update public.faq_groups set is_published = true where id = '00000000-0000-0000-0000-00000000f001';
select tests.as_user('attendee_a');
select is((select count(*)::int from public.faq_entries where id = '00000000-0000-0000-0000-00000000e002'), 1, 'publishing the group reveals its published entries');
select is((select count(*)::int from public.faq_entries where id = '00000000-0000-0000-0000-00000000e003'), 0, 'but not its unpublished ones');
select is((select count(*)::int from public.faq_entries where event_id = tests.event_id('a1')), 2, 'the attendee sees exactly the published entries of published groups (e001 in Virtual, e002 in General)');

-- deleting a group
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$delete from public.faq_groups where id = '00000000-0000-0000-0000-00000000f001'$$), 1, 'an editor deletes a group');
select tests.as_postgres();
select is((select count(*)::int from public.faq_entries where group_id = '00000000-0000-0000-0000-00000000f001'), 0, 'its entries are deleted with it');
select is((select count(*)::int from public.faq_entries where id = '00000000-0000-0000-0000-00000000e001'), 1, 'entries of other groups are unaffected');
select is((select count(*)::int from public.faq_groups where id = '00000000-0000-0000-0000-00000000f002'), 1, 'other groups are unaffected');

-- ============================================================================ venues
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.venues (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'Main Hall')$$, 'an editor creates a venue with just a name');
select tests.as_postgres();
select ok((select not is_published and address is null and notes_md is null from public.venues where event_id = tests.event_id('a1') and name = 'Main Hall'), 'it is unpublished with no address or notes');
select throws_ok($$insert into public.venues (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), 'main hall ')$$, '23505', null, 'a venue name that differs only by case and trailing space is rejected');
select throws_ok($$insert into public.venues (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a1'), E'\tMAIN HALL')$$, '23505', null, 'surrounding whitespace of any kind is ignored for uniqueness');
select lives_ok($$insert into public.venues (organisation_id, event_id, name) values (tests.org_id('a'), tests.event_id('a2'), 'Main Hall')$$, 'the same name is fine in another event');

select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.venues (id, organisation_id, event_id, name, address, notes_md, is_published) values
  ('00000000-0000-0000-0000-00000000a001', tests.org_id('a'), tests.event_id('a1'), 'Annex', E'<b>Floor 2</b>\n450 Example Street\nChicago', 'Use the <i>side</i> door', true)$$, 'an editor saves an address containing markup and line breaks');
select tests.as_user('attendee_a');
select is((select address from public.venues where id = '00000000-0000-0000-0000-00000000a001'), E'<b>Floor 2</b>\n450 Example Street\nChicago', 'the attendee gets the address exactly as typed: markup literal, line breaks kept');
select is((select notes_md from public.venues where id = '00000000-0000-0000-0000-00000000a001'), 'Use the <i>side</i> door', 'and the notes unchanged');

-- ==================================================================== information pages
select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'about', 'About', 'Welcome')$$, 'an editor creates a page');
select tests.as_postgres();
select is((select is_published from public.info_pages where event_id = tests.event_id('a1') and slug = 'about'), false, 'a new page is unpublished');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'about', 'Again', 'x')$$, '23505', null, 'a second page with the same slug in the event is rejected');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a2'), 'about', 'About', 'x')$$, 'the same slug is fine in another event');

select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'wi-fi', 'Wi-Fi', 'x')$$, 'slug wi-fi is accepted');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'day-2-info', 'Day 2', 'x')$$, 'slug day-2-info is accepted');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), '2027', 'Year', 'x')$$, 'an all-digit slug is accepted');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), repeat('a', 60), 'Long', 'x')$$, 'a 60-character slug is accepted');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'About Us', 'x', 'x')$$, '23514', null, 'slug "About Us" is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'ABOUT', 'x', 'x')$$, '23514', null, 'an upper-case slug is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), '-about', 'x', 'x')$$, '23514', null, 'a leading hyphen is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'about-', 'x', 'x')$$, '23514', null, 'a trailing hyphen is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'a--b', 'x', 'x')$$, '23514', null, 'a double hyphen is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'about_us', 'x', 'x')$$, '23514', null, 'an underscore is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), '', 'x', 'x')$$, '23514', null, 'an empty slug is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), repeat('a', 61), 'x', 'x')$$, '23514', null, 'a 61-character slug is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'caf' || chr(233), 'x', 'x')$$, '23514', null, 'a slug with accented characters is rejected');
select throws_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), E'about\n', 'x', 'x')$$, '23514', null, 'a slug with a trailing newline is rejected');

-- renaming
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.info_pages set slug = 'about-the-event' where event_id = tests.event_id('a1') and slug = 'about'$$), 1, 'an editor renames a page to an unused slug');
select lives_ok($$insert into public.info_pages (organisation_id, event_id, slug, title, body_md) values (tests.org_id('a'), tests.event_id('a1'), 'about', 'New about', 'x')$$, 'and the old slug is free again');
select throws_ok($$update public.info_pages set slug = 'wi-fi' where event_id = tests.event_id('a1') and slug = 'about'$$, '23505', null, 'renaming to a slug already in use is rejected');
select throws_ok($$update public.info_pages set slug = 'Bad Slug' where event_id = tests.event_id('a1') and slug = 'about'$$, '23514', null, 'renaming to an invalid slug is rejected');

select * from finish();
rollback;
