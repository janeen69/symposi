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

  it('renders the Ionic app with a router outlet and no menu of its own (the event shell has the split pane)', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('ion-app')).not.toBeNull();
    expect(el.querySelector('ion-router-outlet')).not.toBeNull();
    expect(el.querySelector('ion-split-pane, ion-menu')).toBeNull();
  });
});
