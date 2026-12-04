// Label keys for the attendee schedule screens, with English defaults. Attendee-facing, so
// organisers can reword them per event (the Wording screen lists them).
export const SCHEDULE_LABELS = {
  'schedule.title': 'Schedule',
  'schedule.empty_state': 'No sessions have been published yet.',
  'schedule.day_empty': 'There are no sessions for this day and track.',
  'schedule.days': 'Days',
  'schedule.all_tracks': 'All tracks',
  'schedule.track_filter': 'Track',
  'schedule.time_zone': 'Times are shown in {{timezone}}.',
  'schedule.session.time': '{{start}} to {{end}}',
  'schedule.session.room': 'Room',
  'schedule.session.track': 'Track',
  'schedule.session.type': 'Type',
  'schedule.session.speakers': 'Speakers',
  'schedule.session.back': 'Back to the schedule',
  'schedule.session.not_found': 'This session is not available.',
} as const;
