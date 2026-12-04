import { rememberReturnTo, safeReturnPath, takeReturnTo } from './return-path';

describe('safeReturnPath', () => {
  it('accepts same-app relative paths, with query and fragment', () => {
    for (const ok of ['/', '/e/spring-summit', '/e/spring-summit?org=1#top', '/a/b/c']) expect(safeReturnPath(ok)).toBe(ok);
  });

  it('refuses absolute, protocol-relative and script targets', () => {
    for (const bad of ['https://evil.example', 'http://evil.example/x', '//evil.example', '///evil.example', 'javascript:alert(1)', 'data:text/html,x', 'evil.example', 'e/x', '']) {
      expect(safeReturnPath(bad)).toBe('/');
    }
  });

  it('refuses backslashes and control characters (browsers fold them into slashes)', () => {
    for (const bad of ['/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/\u0000x', '/a\rb', '/\u007f']) expect(safeReturnPath(bad)).toBe('/');
  });

  it('refuses non-strings and over-long values', () => {
    for (const bad of [null, undefined, 42, {}, ['/a'], '/' + 'a'.repeat(2001)]) expect(safeReturnPath(bad)).toBe('/');
  });

  it('does not return to the sign-in screen', () => {
    for (const bad of ['/sign-in', '/sign-in?returnTo=%2F', '/sign-in#x']) expect(safeReturnPath(bad)).toBe('/');
    expect(safeReturnPath('/sign-in-help')).toBe('/sign-in-help');
  });
});

describe('remembered return target', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
  };

  it('is stored once, read once and then gone', () => {
    const s = memory();
    rememberReturnTo('/e/x', s);
    expect(takeReturnTo(s)).toBe('/e/x');
    expect(takeReturnTo(s)).toBeNull();
  });

  it('is validated when stored and when read, so tampered storage cannot redirect away', () => {
    const s = memory();
    rememberReturnTo('//evil.example', s);
    expect(takeReturnTo(s)).toBe('/');
    s.setItem('symposi.returnTo', 'https://evil.example');
    expect(takeReturnTo(s)).toBe('/');
  });

  it('survives unavailable storage', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
    expect(() => rememberReturnTo('/x', broken)).not.toThrow();
    expect(takeReturnTo(broken)).toBeNull();
  });
});
