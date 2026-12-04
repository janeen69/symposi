/**
 * Where to send a person after sign-in. The target comes from a query string or from storage, so
 * it is untrusted: only a same-app relative path is accepted, anything else becomes `/`.
 * This prevents open redirects (`//evil.example`, `https://...`, `javascript:...`, `/\evil`).
 */
const MAX_LENGTH = 2000;
// Backslash and every control character (browsers strip tabs and newlines, so `/\t/evil` would become `//evil`).
// eslint-disable-next-line no-control-regex -- intentional: this check exists to reject control characters
const FORBIDDEN = /[\\\u0000-\u001F\u007F]/;

export function safeReturnPath(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_LENGTH) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
  if (FORBIDDEN.test(raw)) return '/';
  // Returning to the sign-in screen after signing in would loop.
  if (raw === '/sign-in' || raw.startsWith('/sign-in?') || raw.startsWith('/sign-in#')) return '/';
  return raw;
}

const KEY = 'symposi.returnTo';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Keeps the intended path across the Google redirect (the page is reloaded on return). */
export function rememberReturnTo(path: string, storage: Store = sessionStorage): void {
  try { storage.setItem(KEY, safeReturnPath(path)); } catch { /* storage unavailable: the person lands on `/` */ }
}

/** Reads and removes the remembered path, validated again on the way out. */
export function takeReturnTo(storage: Store = sessionStorage): string | null {
  try {
    const raw = storage.getItem(KEY);
    storage.removeItem(KEY);
    return raw === null ? null : safeReturnPath(raw);
  } catch {
    return null;
  }
}
