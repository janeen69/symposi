import { LABEL_DEFAULTS } from '@symposi/domain';
import type { Defaults } from './overrides';

/** The nested shape Transloco expects: `auth.error.generic` is found at translation.auth.error.generic. */
export type Translation = { [key: string]: string | Translation };

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Every registry default with the given (already validated) overrides applied, nested by the
 * dots in the key. Only own properties are walked, so a key such as `constructor.name` cannot
 * touch inherited properties or the prototype. A key that would need a name to be both text
 * and a group is skipped (the registry self-check forbids such keys; this only keeps a bad
 * registry from breaking start-up).
 */
export function buildTranslation(overrides: ReadonlyMap<string, string>, defaults: Defaults = LABEL_DEFAULTS): Translation {
  const root: Translation = {};
  for (const key of Object.keys(defaults)) {
    const parts = key.split('.');
    let node = root;
    let ok = true;
    for (const part of parts.slice(0, -1)) {
      if (!hasOwn(node, part)) node[part] = {};
      const next = node[part];
      if (typeof next === 'string') { ok = false; break; }
      node = next;
    }
    const leaf = parts[parts.length - 1];
    if (!ok || hasOwn(node, leaf)) continue;
    node[leaf] = overrides.get(key) ?? defaults[key];
  }
  return root;
}
