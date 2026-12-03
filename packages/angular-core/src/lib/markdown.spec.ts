import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { MarkdownComponent } from './markdown';

@Component({ imports: [MarkdownComponent], template: `<sym-markdown [source]="source" />` })
class Host {
  source = '';
}

function render(source: string): HTMLElement {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.source = source;
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('MarkdownComponent', () => {
  it('renders formatting, lists and safe links as elements', () => {
    const el = render('Hello **bold** and *soft* [site](https://example.com)\n\n- one\n- two');
    expect(el.querySelector('strong')?.textContent).toBe('bold');
    expect(el.querySelector('em')?.textContent).toBe('soft');
    const a = el.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://example.com');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(el.querySelectorAll('li').length).toBe(2);
  });

  it('keeps hostile input inert: no script, image or javascript link elements, text stays literal', () => {
    const el = render('<script>window.x=1</script> <img src=x onerror="window.x=1">\n\n[go](javascript:window.x=1)');
    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('a')).toBeNull();
    expect(el.textContent).toContain('<script>');
  });
});
