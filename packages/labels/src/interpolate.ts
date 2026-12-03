const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/**
 * Replaces `{{param}}` with the supplied value, as text.
 *  - One pass over the template: inserted values are never scanned again, so a value that
 *    itself contains `{{other}}` stays literal.
 *  - A placeholder with no supplied value is left exactly as written, so a missing parameter
 *    shows up as a visible `{{name}}` rather than a silent blank.
 *  - Only the parameter object's own properties count (`{{toString}}` is not a parameter).
 *  - The replacement is a function, so `$&` or `$1` inside a value is not special.
 * Never parses markup and never throws.
 */
export function interpolate(text: string, params?: Record<string, unknown>): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (match: string, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
    const value = params[name];
    if (value === undefined || value === null) return match;
    try {
      return String(value);
    } catch {
      return match; // a value whose conversion throws is treated as not supplied
    }
  });
}
