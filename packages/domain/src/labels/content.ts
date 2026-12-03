// Label keys for the content pages (FAQ, venues, information pages) and for the content editor's
// error messages, with English defaults. No hard-coded text: organisers can reword these per event.
export const CONTENT_LABELS = {
  'faq.title': 'Frequently asked questions',
  'faq.empty_state': 'No questions have been published yet.',
  'venues.title': 'Venues',
  'venues.address_heading': 'Address',
  'venues.empty_state': 'No venues have been published yet.',
  'pages.empty_state': 'No pages have been published yet.',
  'pages.not_found': 'This page is not available.',
  'content.error.generic': 'Something went wrong while saving. Please try again.',
  'content.error.not_allowed': 'You do not have permission to change content for this event.',
  'content.error.empty': 'This field cannot be empty.',
  'content.error.too_long': 'This text is too long.',
  'content.error.control_chars': 'This text contains characters that are not allowed.',
  'content.error.line_breaks': 'This field must be a single line.',
  'content.error.bad_slug': 'Use lower-case letters and digits separated by single hyphens.',
  'content.error.duplicate': 'That name or address is already used in this event.',
} as const;
