import type { LabelKey } from '@symposi/domain';

/**
 * Every repository method returns a Result instead of throwing: `labelKey` is a registry key
 * the app shows (never a raw error). Failure here includes network errors.
 */
export type Result<T> = { ok: true; value: T } | { ok: false; labelKey: LabelKey };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (labelKey: LabelKey): Result<never> => ({ ok: false, labelKey });

type DbError = { code?: string; message?: string } | null | undefined;

/**
 * Maps a Postgres/PostgREST error to a label key. 42501 is what RLS and the guard triggers
 * raise for a forbidden write. Everything else is generic: raw database errors never reach users.
 */
export function fromDbError(error: DbError, notAllowed: LabelKey, generic: LabelKey): Result<never> {
  return fail(error?.code === '42501' ? notAllowed : generic);
}
