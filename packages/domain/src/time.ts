// Event-local time. Sessions are stored as UTC instants; people read and type them in the event's
// IANA time zone. Pure functions on Intl only (no dependency), so they run in both apps and in tests.

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The wall-clock parts of an instant in a zone. Throws RangeError for an unknown zone. */
function partsAt(ms: number, timeZone: string): Parts {
  const out: Record<string, number> = {};
  for (const p of formatterFor(timeZone).formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = Number(p.value);
  return { year: out['year'], month: out['month'], day: out['day'], hour: out['hour'] === 24 ? 0 : out['hour'], minute: out['minute'], second: out['second'] };
}

/** The zone's offset from UTC at an instant, in milliseconds (positive east of Greenwich). */
function offsetAt(ms: number, timeZone: string): number {
  const p = partsAt(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Whether the zone name is one this runtime knows. */
export function isTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * Turns a local date and time typed in the event's zone (`2027-06-01T09:00`) into a UTC instant
 * (ISO string). A time that does not exist there (the hour skipped when clocks go forward) gives
 * `null`; a time that happens twice (clocks go back) is the first occurrence. Bad input or an unknown zone gives `null`.
 */
export function zonedLocalToUtc(local: string, timeZone: string): string | null {
  const m = LOCAL.exec(local);
  if (!m || !isTimeZone(timeZone)) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59) return null;
  const DAY = 86_400_000;
  const candidates = new Set<number>();
  for (const probe of [asUtc - DAY, asUtc + DAY]) {
    const candidate = asUtc - offsetAt(probe, timeZone);
    if (utcToZonedLocal(new Date(candidate).toISOString(), timeZone) === local) candidates.add(candidate);
  }
  if (candidates.size === 0) return null;
  return new Date(Math.min(...candidates)).toISOString();
}

/** A UTC instant as the local date and time in the zone, in the form a `datetime-local` input takes. `null` if the input is not a date or the zone is unknown. */
export function utcToZonedLocal(iso: string, timeZone: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || !isTimeZone(timeZone)) return null;
  const p = partsAt(ms, timeZone);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The calendar day (`2027-06-01`) an instant falls on in the zone. A session belongs to the day it starts. */
export function dayKeyInZone(iso: string, timeZone: string): string | null {
  return utcToZonedLocal(iso, timeZone)?.slice(0, 10) ?? null;
}

/** Formats an instant in the zone with Intl options (for example `{ hour: '2-digit', minute: '2-digit' }`). Falls back to the ISO text for bad input. */
export function formatInZone(iso: string, timeZone: string, options: Intl.DateTimeFormatOptions, locale = 'en'): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || !isTimeZone(timeZone)) return iso;
  return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(ms));
}
