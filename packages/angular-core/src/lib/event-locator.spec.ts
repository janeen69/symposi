import { pathEventLocator as locator } from './event-locator';

describe('path event locator', () => {
  it('reads the slug from /e/{slug} with or without a tail, query or fragment', () => {
    expect(locator.slugFromUrl('/e/spring-summit')).toBe('spring-summit');
    expect(locator.slugFromUrl('/e/spring-summit/faq')).toBe('spring-summit');
    expect(locator.slugFromUrl('/e/spring-summit?org=1')).toBe('spring-summit');
    expect(locator.slugFromUrl('/e/spring-summit#x')).toBe('spring-summit');
  });

  it('is null for other URLs and for malformed escapes', () => {
    for (const url of ['/', '/e', '/e/', '/events/x', '/sign-in', '/x/e/y', '/e/%E0%A4%A']) expect(locator.slugFromUrl(url)).toBeNull();
  });

  it('builds URLs, encoding odd slugs, and round-trips them', () => {
    expect(locator.urlFor('spring-summit')).toBe('/e/spring-summit');
    for (const slug of ['a b', 'é', 'a/b', 'a?b', 'a#b', '100%']) expect(locator.slugFromUrl(locator.urlFor(slug))).toBe(slug);
  });
});
