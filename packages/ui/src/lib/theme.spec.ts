import { applyEventTheme, clearEventTheme, contrastRatio, deriveColour, parseHex } from './theme';

describe('parseHex', () => {
  it('accepts #rrggbb in either case', () => {
    expect(parseHex('#112233')).toEqual([17, 34, 51]);
    expect(parseHex('#AABBCC')).toEqual([170, 187, 204]);
  });

  it('refuses everything else', () => {
    for (const bad of ['', '#fff', '112233', '#11223', '#1122333', '#gggggg', 'red', 'rgb(1,2,3)', 'url(x)', '#112233; background:red', null, undefined, 5]) {
      expect(parseHex(bad)).toBeNull();
    }
  });
});

describe('deriveColour', () => {
  it('picks white text on dark colours and black on light ones', () => {
    expect(deriveColour('#112233')?.contrast).toBe('#ffffff');
    expect(deriveColour('#ffee88')?.contrast).toBe('#000000');
  });

  it('gives shade and tint around the colour and an rgb triple', () => {
    const c = deriveColour('#3880ff');
    expect(c?.rgb).toBe('56,128,255');
    expect(c?.shade).not.toBe(c?.base);
    expect(c?.tint).not.toBe(c?.base);
  });

  it('always reaches AA contrast for the text colour, including mid greys (the hardest case)', () => {
    for (const hex of ['#777777', '#767676', '#757575', '#808080', '#6f6f6f', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#800000']) {
      const c = deriveColour(hex);
      const base = parseHex(c?.base);
      const text = parseHex(c?.contrast);
      expect(base && text, hex).toBeTruthy();
      if (base && text) expect(contrastRatio(base, text), hex).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is null for invalid input', () => {
    expect(deriveColour('nope')).toBeNull();
  });
});

describe('applyEventTheme', () => {
  const root = () => document.documentElement.getAttribute('style') ?? '';

  it('sets the variables on the element only, never on :root', () => {
    const before = root();
    const el = document.createElement('div');
    applyEventTheme(el, { primary: '#112233', accent: '#ffee88' });
    expect(el.style.getPropertyValue('--ion-color-primary')).toBe('#112233');
    expect(el.style.getPropertyValue('--ion-color-primary-contrast')).toBe('#ffffff');
    expect(el.style.getPropertyValue('--ion-color-secondary')).toBe('#ffee88');
    expect(root()).toBe(before);
  });

  it('ignores a malformed colour and keeps the neutral value for it', () => {
    const el = document.createElement('div');
    applyEventTheme(el, { primary: 'not-a-colour', accent: '#ffee88' });
    expect(el.style.getPropertyValue('--ion-color-primary')).toBe('');
    expect(el.style.getPropertyValue('--ion-color-secondary')).toBe('#ffee88');
  });

  it('an unbranded event sets nothing', () => {
    const el = document.createElement('div');
    applyEventTheme(el, { primary: null, accent: undefined });
    expect(el.getAttribute('style') ?? '').toBe('');
  });

  it('applying a second event replaces the first one completely', () => {
    const el = document.createElement('div');
    applyEventTheme(el, { primary: '#112233', accent: '#ffee88' });
    applyEventTheme(el, { primary: '#445566', accent: null });
    expect(el.style.getPropertyValue('--ion-color-primary')).toBe('#445566');
    expect(el.style.getPropertyValue('--ion-color-secondary')).toBe('');
    clearEventTheme(el);
    expect(el.getAttribute('style') ?? '').toBe('');
  });
});
