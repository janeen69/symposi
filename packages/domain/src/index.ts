// Platform-defined value lists shared by the database schema and the apps. This package
// has no dependencies so it is safe to bundle into the browser. The database CHECK
// constraints are generated from these constants; index.test.ts fails if they drift.

export const EVENT_STATUSES = ['draft', 'published', 'live', 'archived'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_ROLES = [
  'attendee',
  'speaker',
  'organiser_owner',
  'organiser_editor',
  'organiser_viewer',
] as const;
export type EventRole = (typeof EVENT_ROLES)[number];

export const ORGANISER_ROLES = ['organiser_owner', 'organiser_editor', 'organiser_viewer'] as const satisfies readonly EventRole[];
export const PARTICIPANT_ROLES = ['attendee', 'speaker'] as const satisfies readonly EventRole[];

export const SPONSOR_ROLES = ['team_lead', 'marketing_lead', 'booth_staff'] as const;
export type SponsorRole = (typeof SPONSOR_ROLES)[number];
export * from './labels/auth';
export * from './labels/labels';
export * from './labels/registry';
export * from './content';
export * from './labels/content';
export * from './labels/manage';
export * from './labels/shell';
export * from './cache';
export * from './schedule';
export * from './time';
export * from './labels/schedule';
export * from './feedback';
export * from './polls';
