import { type ContentFieldValidation, type FieldRule, type TextProblem, validateFieldRules } from './content';

// Limits for the schedule tables (tracks, rooms, session types, speakers, sessions). The database
// CHECK constraints are built from these, and a unit test in this package keeps them in step.

export const SCHEDULE_LIMITS = {
  listName: 80,
  speakerName: 120,
  speakerTitle: 120,
  speakerCompany: 120,
  speakerBio: 5000,
  sessionTitle: 160,
  sessionAbstract: 10000,
} as const;

export type ScheduleKind = 'track' | 'room' | 'session_type' | 'speaker' | 'session';

/** The checked text fields of each schedule kind (camelCase, as the repository receives them). Times are checked separately. */
export const SCHEDULE_FIELDS: Record<ScheduleKind, Record<string, FieldRule>> = {
  track: { name: { kind: 'line', max: SCHEDULE_LIMITS.listName } },
  session_type: { name: { kind: 'line', max: SCHEDULE_LIMITS.listName } },
  room: { name: { kind: 'line', max: SCHEDULE_LIMITS.listName } },
  speaker: {
    name: { kind: 'line', max: SCHEDULE_LIMITS.speakerName },
    jobTitle: { kind: 'line', max: SCHEDULE_LIMITS.speakerTitle, optional: true },
    company: { kind: 'line', max: SCHEDULE_LIMITS.speakerCompany, optional: true },
    bioMd: { kind: 'markdown', max: SCHEDULE_LIMITS.speakerBio, optional: true },
  },
  session: {
    title: { kind: 'line', max: SCHEDULE_LIMITS.sessionTitle },
    abstractMd: { kind: 'markdown', max: SCHEDULE_LIMITS.sessionAbstract, optional: true },
  },
};

export type ScheduleProblem = TextProblem | 'bad_time';
export type ScheduleFieldValidation = { ok: true } | { ok: false; field: string; reason: ScheduleProblem };

const isInstant = (v: unknown): v is string => typeof v === 'string' && v !== '' && !Number.isNaN(Date.parse(v));

/**
 * Validates the fields a create or update supplies. Same contract as `validateContentFields`
 * (`partial` checks only the fields given). For a session, `startAt` and `endAt` are ISO instants:
 * a create needs both, and when both are present the end must be after the start (`bad_time`).
 * An update that changes only one of them cannot be checked here; the database checks the pair.
 */
export function validateScheduleFields(kind: ScheduleKind, fields: Record<string, unknown>, options: { partial?: boolean } = {}): ScheduleFieldValidation {
  const text: ContentFieldValidation = validateFieldRules(SCHEDULE_FIELDS[kind], fields, options);
  if (!text.ok) return text;
  if (kind !== 'session') return { ok: true };
  const { startAt, endAt } = fields;
  if (!options.partial && (startAt === undefined || endAt === undefined)) return { ok: false, field: startAt === undefined ? 'startAt' : 'endAt', reason: 'bad_time' };
  for (const [field, value] of [['startAt', startAt], ['endAt', endAt]] as const) {
    if (value !== undefined && !isInstant(value)) return { ok: false, field, reason: 'bad_time' };
  }
  if (isInstant(startAt) && isInstant(endAt) && Date.parse(endAt) <= Date.parse(startAt)) return { ok: false, field: 'endAt', reason: 'bad_time' };
  return { ok: true };
}
