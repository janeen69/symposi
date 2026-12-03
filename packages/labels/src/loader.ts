import { LABEL_DEFAULTS } from '@symposi/domain';
import { type Defaults, type LabelRow, usableOverrides } from './overrides';
import { buildTranslation, type Translation } from './translation';

/** Where the last translation came from. */
export type LoaderSource = 'network' | 'cache' | 'defaults';

/** Implemented by packages/offline later: the complete override list of one event, replaced wholesale. */
export interface LabelsCache {
  read(eventId: string): Promise<LabelRow[] | null>;
  write(eventId: string, rows: LabelRow[]): Promise<void>;
}

/**
 * The shape of Transloco's `TranslocoLoader` (`getTranslation(lang, data?)` returning an
 * Observable or Promise of the translation), declared structurally so this package has no
 * Angular dependency. Apps register it with a factory per event.
 */
export interface TranslocoLoaderShape {
  getTranslation(lang: string): Promise<Translation>;
}

export interface EventLabelsLoader extends TranslocoLoaderShape {
  readonly eventId: string;
  /** Set by every getTranslation call; null before the first. Lets the app tell the user the wording may be out of date. */
  source: LoaderSource | null;
}

export type LoaderOptions = {
  eventId: string;
  /** Reads the event's complete override list (e.g. LabelsRepository.listOverrides). */
  fetchOverrides: () => Promise<LabelRow[]>;
  cache?: LabelsCache;
  /** How long to wait for the fetch before falling back; offline fetches can hang. Default 8000. */
  timeoutMs?: number;
  defaults?: Defaults;
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

/** Runs `fn` and returns its result, or null if it throws or rejects (a cache or a fetch must never break loading). */
async function attempt<T>(fn: () => Promise<T> | T): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * Loader bound to ONE event: every registry default with that event's valid overrides applied.
 * Fetch, then fall back to the cache, then to defaults alone, so an app is never without text.
 * Only English exists, so any `lang` returns the English translation.
 */
export function createEventLabelsLoader(options: LoaderOptions): EventLabelsLoader {
  const { eventId, fetchOverrides, cache, timeoutMs = 8000, defaults = LABEL_DEFAULTS } = options;
  const loader: EventLabelsLoader = {
    eventId,
    source: null,
    async getTranslation() {
      const fetched = await attempt(() => withTimeout(fetchOverrides(), timeoutMs));
      let rows: LabelRow[];
      let source: LoaderSource;
      if (fetched) {
        rows = fetched;
        source = 'network';
        if (cache) await attempt(() => cache.write(eventId, fetched)); // a failed cache write never breaks loading
      } else {
        const cached = cache ? await attempt(() => cache.read(eventId)) : null;
        if (cached) { rows = cached; source = 'cache'; } else { rows = []; source = 'defaults'; }
      }
      loader.source = source;
      return buildTranslation(usableOverrides(eventId, rows, defaults), defaults);
    },
  };
  return loader;
}
