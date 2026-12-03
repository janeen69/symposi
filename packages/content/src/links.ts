const MAX_URL_LENGTH = 2000;

// http(s): a plain ASCII hostname of dot-separated labels (IDN must be given in punycode), optional port, then path/query/fragment.
// No userinfo: "https://trusted.example@evil.example/" must not pass for a trusted-looking link.
const LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'; // a hostname label: no leading or trailing hyphen, never empty
const HTTP = new RegExp(`^https?://${LABEL}(?:\\.${LABEL})*(?::\\d{1,5})?(?:[/?#][^\\s]*)?$`, 'i');
const MAILTO = /^mailto:[^\s<>"'\\@]+@[^\s<>"'\\@]+$/i;
const MAILTO_WITH_QUERY = /^mailto:[^\s<>"'\\@]+@[^\s<>"'\\@?]+\?[^\s<>"'\\]*$/i;
const TEL = /^tel:[+0-9().;#*-]{3,40}$/i;

/** Characters that must never appear in a link address: whitespace, controls, quotes, angle brackets, backslash, backtick. */
// eslint-disable-next-line no-control-regex -- intentional: this check exists to reject control characters
const FORBIDDEN = /[\s\u0000-\u001F\u007F-\u009F"'<>\\`]/;

/**
 * The address if it is safe to make a link, otherwise null.
 * Only absolute https, http, mailto and tel URLs pass, matched strictly and WITHOUT trimming,
 * decoding entities or normalising: anything else (javascript:, data:, vbscript:, relative or
 * protocol-relative addresses, obfuscated schemes, surrounding spaces) is not a link and is
 * shown as literal text.
 */
export function safeHref(url: string): string | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_URL_LENGTH) return null;
  if (FORBIDDEN.test(url)) return null;
  if (HTTP.test(url) || MAILTO.test(url) || MAILTO_WITH_QUERY.test(url) || TEL.test(url)) return url;
  return null;
}
