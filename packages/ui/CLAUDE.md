# packages/ui

Shared Ionic components for the attendee and manage apps (and the private platform app): the event
theme, sign-in and MFA screens, the event list, not-found, and the two layout shells. Spec:
`openspec/specs/app-shell/event-entry/spec.md` (after archive; until then the change
`add-app-shell-and-sign-in`).

## Rules

- **Presentation only.** Components take data and text through inputs and emit what the person did.
  No Supabase, no repositories, no `SessionStore`, no routing. `@nx/enforce-module-boundaries` rejects
  `@supabase/*`, `packages/data-access` and either app (tag `type:ui`). Pages that need state live in
  `packages/angular-core/src/lib/pages` and compose these components.
- **No literal attendee-facing text.** Every heading, button and message comes from a label key through
  the `labels` input (`Labels`: `{ t(key) }`). Register new keys with an English default in
  `packages/domain/src/labels/shell.ts`. Tests use `keyLabels` and `literalText()` (`src/lib/testing.ts`)
  to prove nothing is hard-coded; do the same for every new component.
- **Event colours** go through `applyEventTheme(element, colours)`: `#rrggbb` only, anything else is
  ignored, and the Ionic variables are set on the shell's own element, never on `:root`, so one event's
  colours cannot reach another event or the sign-in screen. Text colour is chosen for WCAG AA contrast.
- **Layout:** the attendee shell works from 360px. The manage shell shows the menu beside the content from
  1024px (`ManageShellComponent.SPLIT_PANE_QUERY`) and behind a toggle below it. The menu belongs to the
  event shell, not to the app root, so sign-in and MFA screens have none.
- Components are OnPush, standalone, selector prefix `sym-`. Put a `data-testid` on anything an end-to-end test drives.

## Ionic keeps the pages it leaves

`ion-router-outlet` keeps a page in the DOM (hidden) when you navigate away, and shows the **same instance**
when you come back. Anything a page remembers (the sign-in code step, an error, an event list) survives.
Reset it in `ionViewWillEnter()`, as `SignInPage`, `MfaEnrolPage`, `EventListPage` do. In end-to-end tests
use `shown()` and `only()` from `e2e/support.ts`: during a transition two pages are both on screen.

## Commands

`npx nx test ui` (component tests, jsdom with a `matchMedia` stub), `npx nx lint ui`.
