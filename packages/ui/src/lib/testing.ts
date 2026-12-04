import type { ComponentFixture } from '@angular/core/testing';
import type { Labels } from './labels';

/** Labels that show the key itself, so a test can tell label-driven text from literal text. */
export const keyLabels: Labels = { t: (key) => `[${key}]` };

/** Text outside `[label.key]` tokens, with whitespace and punctuation removed. Must be empty: no literal attendee-facing text. */
export function literalText(fixture: ComponentFixture<unknown>): string {
  const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
  return text.replace(/\[[a-z0-9_.]+\]/g, '').replace(/[\s:–.,-]/g, '');
}

export function typeInto(host: HTMLElement, selector: string, value: string): void {
  const el = host.querySelector(selector);
  if (!el) throw new Error(`no element ${selector}`);
  el.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
}

export function submit(host: HTMLElement): void {
  host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
}
