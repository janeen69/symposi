import { addIcons } from 'ionicons';
import { albumsOutline, calendarOutline, chatbubblesOutline, documentTextOutline, helpCircleOutline, listOutline, locationOutline, logOutOutline, peopleOutline, speedometerOutline, statsChartOutline, textOutline } from 'ionicons/icons';
import type { MenuEntry } from '@symposi/ui';

// Register only the icons the menu uses: they are bundled, and none is fetched from the network.
addIcons({
  'speedometer-outline': speedometerOutline,
  'document-text-outline': documentTextOutline,
  'help-circle-outline': helpCircleOutline,
  'location-outline': locationOutline,
  'text-outline': textOutline,
  'calendar-outline': calendarOutline,
  'people-outline': peopleOutline,
  'list-outline': listOutline,
  'albums-outline': albumsOutline,
  'chatbubbles-outline': chatbubblesOutline,
  'stats-chart-outline': statsChartOutline,
  'log-out-outline': logOutOutline,
});

/** The organiser menu of an open event: the areas first, then the actions. Paths are relative to /e/{slug}. */
export const MANAGE_MENU: readonly MenuEntry[] = [
  { id: 'overview', labelKey: 'manage.nav.overview', icon: 'speedometer-outline', path: '' },
  { id: 'pages', labelKey: 'manage.nav.pages', icon: 'document-text-outline', path: 'pages' },
  { id: 'faq', labelKey: 'manage.nav.faq', icon: 'help-circle-outline', path: 'faq' },
  { id: 'venues', labelKey: 'manage.nav.venues', icon: 'location-outline', path: 'venues' },
  { id: 'sessions', labelKey: 'manage.nav.sessions', icon: 'calendar-outline', path: 'sessions' },
  { id: 'speakers', labelKey: 'manage.nav.speakers', icon: 'people-outline', path: 'speakers' },
  { id: 'lists', labelKey: 'manage.nav.lists', icon: 'list-outline', path: 'lists' },
  { id: 'polls', labelKey: 'manage.nav.polls', icon: 'stats-chart-outline', path: 'polls' },
  { id: 'feedback', labelKey: 'manage.nav.feedback', icon: 'chatbubbles-outline', path: 'feedback' },
  { id: 'wording', labelKey: 'manage.nav.wording', icon: 'text-outline', path: 'wording' },
  { id: 'events', labelKey: 'shell.events.title', icon: 'albums-outline', action: 'showEvents' },
  { id: 'sign-out', labelKey: 'shell.signout', icon: 'log-out-outline', action: 'signOut' },
];

/** Which area an address under /e/{slug} belongs to: the first segment after the slug. */
export function activeAreaId(url: string): string {
  const area = url.split(/[?#]/)[0].split('/').filter(Boolean)[2] ?? ''; // e / {slug} / {area}
  return MANAGE_MENU.find((e) => e.path !== undefined && e.path === area)?.id ?? 'overview';
}
