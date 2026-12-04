/**
 * Event branding as Ionic colour variables.
 *
 * Colours come from organisers, so they are validated (`#rrggbb` only) before use and anything
 * else is ignored, leaving the neutral theme. Variables are set on the element you pass (the
 * event shell), never on `:root`, so one event's colours cannot be inherited by another event or
 * by the sign-in screen.
 */
export type EventColours = { primary?: string | null; accent?: string | null };

const HEX = /^#[0-9a-fA-F]{6}$/;
const MIN_CONTRAST = 4.5; // WCAG 2.2 AA for normal text

type Rgb = [number, number, number];

export function parseHex(value: unknown): Rgb | null {
  if (typeof value !== 'string' || !HEX.test(value)) return null;
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

const toHex = ([r, g, b]: Rgb) => '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
export const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export const contrastRatio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (from: Rgb, to: Rgb, amount: number): Rgb => from.map((c, i) => c + (to[i] - c) * amount) as Rgb;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

export type DerivedColour = { base: string; rgb: string; contrast: string; contrastRgb: string; shade: string; tint: string };

/** The variables for one colour, or null when it is invalid or no text colour reads on it at AA. */
export function deriveColour(value: unknown): DerivedColour | null {
  const rgb = parseHex(value);
  if (!rgb) return null;
  const onWhite = contrastRatio(rgb, WHITE);
  const onBlack = contrastRatio(rgb, BLACK);
  const text = onWhite >= onBlack ? WHITE : BLACK;
  if (Math.max(onWhite, onBlack) < MIN_CONTRAST) return null;
  return {
    base: toHex(rgb),
    rgb: rgb.join(','),
    contrast: toHex(text),
    contrastRgb: text.join(','),
    shade: toHex(mix(rgb, BLACK, 0.12)),
    tint: toHex(mix(rgb, WHITE, 0.1)),
  };
}

const SLOTS = { primary: 'primary', accent: 'secondary' } as const;
const SUFFIXES = ['', '-rgb', '-contrast', '-contrast-rgb', '-shade', '-tint'];
const names = (slot: string) => SUFFIXES.map((s) => `--ion-color-${slot}${s}`);

/** Removes every colour variable this module can set. */
export function clearEventTheme(el: HTMLElement): void {
  for (const slot of Object.values(SLOTS)) for (const name of names(slot)) el.style.removeProperty(name);
}

/** Replaces the element's event colours with these. Missing or invalid values keep the neutral theme. */
export function applyEventTheme(el: HTMLElement, colours: EventColours): void {
  clearEventTheme(el);
  for (const [key, slot] of Object.entries(SLOTS) as [keyof typeof SLOTS, string][]) {
    const c = deriveColour(colours[key]);
    if (!c) continue;
    const values = [c.base, c.rgb, c.contrast, c.contrastRgb, c.shade, c.tint];
    names(slot).forEach((name, i) => el.style.setProperty(name, values[i]));
  }
}
