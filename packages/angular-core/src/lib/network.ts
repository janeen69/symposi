import { InjectionToken } from '@angular/core';

/** Whether the device is online, injectable so tests (and later the offline layer) can control it. */
export interface Network {
  isOnline(): boolean;
  /** Calls back each time the device comes back online; returns the unsubscribe function. */
  onOnline(callback: () => void): () => void;
}

export const NETWORK = new InjectionToken<Network>('NETWORK', {
  providedIn: 'root',
  factory: () => ({
    isOnline: () => navigator.onLine,
    onOnline: (callback) => {
      window.addEventListener('online', callback);
      return () => window.removeEventListener('online', callback);
    },
  }),
});
