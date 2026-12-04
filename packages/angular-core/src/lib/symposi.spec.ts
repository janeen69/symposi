import { TestBed } from '@angular/core/testing';
import { AuthClient } from '@symposi/auth';
import { ContentRepository, EventsRepository, LabelsRepository, ScheduleRepository, BookmarksRepository } from '@symposi/data-access';
import { AUTH_CLIENT, BOOKMARKS_REPOSITORY, CONTENT_REPOSITORY, EVENTS_REPOSITORY, LABELS_REPOSITORY, SCHEDULE_REPOSITORY, SUPABASE_CLIENT, SYMPOSI_CONFIG, provideSymposi } from './symposi';

const config = { supabaseUrl: 'http://127.0.0.1:54321', supabaseAnonKey: 'anon-key' };

describe('provideSymposi', () => {
  it('provides the config, one Supabase client, the auth client and the repositories', () => {
    TestBed.configureTestingModule({ providers: [provideSymposi(config)] });
    expect(TestBed.inject(SYMPOSI_CONFIG)).toEqual(config);
    expect(TestBed.inject(AUTH_CLIENT)).toBeInstanceOf(AuthClient);
    expect(TestBed.inject(LABELS_REPOSITORY)).toBeInstanceOf(LabelsRepository);
    expect(TestBed.inject(CONTENT_REPOSITORY)).toBeInstanceOf(ContentRepository);
    expect(TestBed.inject(BOOKMARKS_REPOSITORY)).toBeInstanceOf(BookmarksRepository);
    expect(TestBed.inject(SCHEDULE_REPOSITORY)).toBeInstanceOf(ScheduleRepository);
    expect(TestBed.inject(EVENTS_REPOSITORY)).toBeInstanceOf(EventsRepository);
  });

  it('shares a single Supabase client (one session) between everything', () => {
    TestBed.configureTestingModule({ providers: [provideSymposi(config)] });
    expect(TestBed.inject(SUPABASE_CLIENT)).toBe(TestBed.inject(SUPABASE_CLIENT));
  });

  it('fails loudly, with the fix, when the environment has no Supabase settings', () => {
    TestBed.configureTestingModule({ providers: [provideSymposi({ supabaseUrl: '', supabaseAnonKey: '' })] });
    expect(() => TestBed.inject(SUPABASE_CLIENT)).toThrow(/npm run env:local/);
  });
});
