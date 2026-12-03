import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('manage App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideIonicAngular(), provideRouter([])],
    }).compileComponents();
  });

  it('renders the Ionic split-pane shell that shows the side menu from 1024px', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const pane = el.querySelector('ion-split-pane');
    expect(pane).not.toBeNull();
    expect(pane?.getAttribute('when')).toBe('(min-width: 1024px)');
    expect(el.querySelector('ion-menu')).not.toBeNull();
    expect(el.querySelector('ion-router-outlet')).not.toBeNull();
  });
});
