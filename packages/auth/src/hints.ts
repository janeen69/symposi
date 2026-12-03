import type { AuthLabelKey } from '@symposi/domain';
import type { AssuranceState } from './client';

export type MembershipRow = { event_id: string; roles: string[] };

/**
 * DISPLAY HINTS ONLY. This is not authorisation. Row-level security and the AAL2 checks
 * in the database decide every request; a client that lies about roles is still denied.
 * Use these to choose what to show, never to decide what is allowed.
 */
export function roleHints(memberships: MembershipRow[]) {
  const organiser = (r: string) => r.startsWith('organiser_');
  return {
    organiserEventIds: memberships.filter((m) => m.roles.some(organiser)).map((m) => m.event_id),
    participantEventIds: memberships.filter((m) => m.roles.some((r) => r === 'attendee' || r === 'speaker')).map((m) => m.event_id),
    get isOrganiserSomewhere() {
      return this.organiserEventIds.length > 0;
    },
  };
}

export type MfaStep = { action: 'none' } | { action: 'challenge' | 'enrol'; labelKey: AuthLabelKey };

/**
 * What to tell the user before showing organiser screens, from the session's assurance
 * level. `next === 'aal2'` means a verified factor exists, so a challenge is possible.
 */
export function mfaStep(needsOrganiserAccess: boolean, assurance: AssuranceState): MfaStep {
  if (!needsOrganiserAccess || assurance.current === 'aal2') return { action: 'none' };
  if (assurance.next === 'aal2') return { action: 'challenge', labelKey: 'auth.mfa.challenge_required' };
  return { action: 'enrol', labelKey: 'auth.mfa.enrol_required' };
}
