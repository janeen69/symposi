import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { SessionStore } from '@symposi/angular-core';
import { NoAccessPage } from './no-access.page';

describe('manage no-access page', () => {
  it('tells a person who organises no event so, shows nothing else, and can sign out', async () => {
    const signOut = vi.fn(async () => ({ ok: true }));
    TestBed.configureTestingModule({ providers: [provideIonicAngular(), provideRouter([]), { provide: SessionStore, useValue: { signOut } }] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(NoAccessPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="no-access"]')?.textContent).toBe('This account does not manage any events.');
    expect(host.querySelector('sym-manage-shell, [data-testid="event-name"]')).toBeNull();
    (host.querySelector('[data-testid="sign-out"]') as HTMLElement).click();
    await fixture.whenStable();
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });
});
