import { EnvironmentProviders, InjectionToken, inject, makeEnvironmentProviders } from '@angular/core';
import { AuthClient } from '@symposi/auth';
import { BookmarksRepository, ContentRepository, EventsRepository, FeedbackRepository, LabelsRepository, PollsRepository, ScheduleRepository, createSupabaseClient, type SupabaseClient } from '@symposi/data-access';

export type SymposiConfig = {
  supabaseUrl: string;
  /** The public anon key. Never the service key. */
  supabaseAnonKey: string;
};

export const SYMPOSI_CONFIG = new InjectionToken<SymposiConfig>('SYMPOSI_CONFIG');
export const SUPABASE_CLIENT = new InjectionToken<SupabaseClient>('SUPABASE_CLIENT');
export const AUTH_CLIENT = new InjectionToken<AuthClient>('AUTH_CLIENT');
export const LABELS_REPOSITORY = new InjectionToken<LabelsRepository>('LABELS_REPOSITORY');
export const CONTENT_REPOSITORY = new InjectionToken<ContentRepository>('CONTENT_REPOSITORY');
export const BOOKMARKS_REPOSITORY = new InjectionToken<BookmarksRepository>('BOOKMARKS_REPOSITORY');
export const FEEDBACK_REPOSITORY = new InjectionToken<FeedbackRepository>('FEEDBACK_REPOSITORY');
export const POLLS_REPOSITORY = new InjectionToken<PollsRepository>('POLLS_REPOSITORY');
export const SCHEDULE_REPOSITORY = new InjectionToken<ScheduleRepository>('SCHEDULE_REPOSITORY');
export const EVENTS_REPOSITORY = new InjectionToken<EventsRepository>('EVENTS_REPOSITORY');

/**
 * Wires the backend packages into Angular dependency injection, once, for both apps.
 *
 * One Supabase client (so one session and RLS for every query); the auth client reading the same
 * localStorage the session is persisted to (so it can start offline); and the repositories. Components
 * inject the repositories and never create a Supabase client or call it directly.
 */
export function provideSymposi(config: SymposiConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: SYMPOSI_CONFIG, useValue: config },
    {
      provide: SUPABASE_CLIENT,
      useFactory: () => createSupabaseClient({ url: config.supabaseUrl, anonKey: config.supabaseAnonKey, storage: localStorage }),
    },
    { provide: AUTH_CLIENT, useFactory: () => new AuthClient(inject(SUPABASE_CLIENT), { storage: localStorage }) },
    { provide: LABELS_REPOSITORY, useFactory: () => new LabelsRepository(inject(SUPABASE_CLIENT)) },
    { provide: CONTENT_REPOSITORY, useFactory: () => new ContentRepository(inject(SUPABASE_CLIENT)) },
    { provide: BOOKMARKS_REPOSITORY, useFactory: () => new BookmarksRepository(inject(SUPABASE_CLIENT)) },
    { provide: FEEDBACK_REPOSITORY, useFactory: () => new FeedbackRepository(inject(SUPABASE_CLIENT)) },
    { provide: POLLS_REPOSITORY, useFactory: () => new PollsRepository(inject(SUPABASE_CLIENT)) },
    { provide: SCHEDULE_REPOSITORY, useFactory: () => new ScheduleRepository(inject(SUPABASE_CLIENT)) },
    { provide: EVENTS_REPOSITORY, useFactory: () => new EventsRepository(inject(SUPABASE_CLIENT)) },
  ]);
}
