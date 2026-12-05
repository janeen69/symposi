import { addIcons } from 'ionicons';
import { calendarOutline, helpCircleOutline, homeOutline, statsChartOutline, informationCircleOutline, locationOutline, logOutOutline, swapHorizontalOutline } from 'ionicons/icons';
import type { MenuEntry } from '@symposi/ui';

// Register only the icons the menu uses, so only they are bundled and none is fetched from the network (offline-first).
addIcons({
  'home-outline': homeOutline,
  'calendar-outline': calendarOutline,
  'information-circle-outline': informationCircleOutline,
  'help-circle-outline': helpCircleOutline,
  'location-outline': locationOutline,
  'stats-chart-outline': statsChartOutline,
  'swap-horizontal-outline': swapHorizontalOutline,
  'log-out-outline': logOutOutline,
});

/**
 * The side menu of an open event: the event's areas first, then the actions, last. Icons and order
 * are configuration; every label is a label key the organiser can reword. Paths are relative to /e/{slug}.
 */
export const EVENT_MENU: readonly MenuEntry[] = [
  { id: 'home', labelKey: 'nav.home', icon: 'home-outline', path: '' },
  { id: 'schedule', labelKey: 'schedule.title', icon: 'calendar-outline', path: 'schedule' },
  { id: 'polls', labelKey: 'polls.title', icon: 'stats-chart-outline', path: 'polls' },
  { id: 'info', labelKey: 'pages.title', icon: 'information-circle-outline', path: 'pages' },
  { id: 'faq', labelKey: 'faq.title', icon: 'help-circle-outline', path: 'faq' },
  { id: 'venues', labelKey: 'venues.title', icon: 'location-outline', path: 'venues' },
  { id: 'switch-event', labelKey: 'shell.events.switch', icon: 'swap-horizontal-outline', action: 'switchEvent' },
  { id: 'sign-out', labelKey: 'shell.signout', icon: 'log-out-outline', action: 'signOut' },
];

/** Which area an address under /e/{slug} belongs to: the first segment after the slug. */
export function activeAreaId(url: string): string {
  const path = url.split(/[?#]/)[0];
  const area = path.split('/').filter(Boolean)[2] ?? ''; // e / {slug} / {area}
  return EVENT_MENU.find((e) => e.path !== undefined && e.path === area)?.id ?? 'home';
}
