/** What an action entry does. The page decides how (routing, sign-out); the shell only reports it. */
export type MenuAction = 'switchEvent' | 'showEvents' | 'signOut';

/**
 * One entry of the attendee side menu, as configuration: the app supplies the list and the shell
 * draws it in order. `labelKey` is a label key (never literal text). `icon` is an Ionicon name,
 * registered by the app with `addIcons`; an entry without one, or with an unknown one, shows no icon.
 * An entry either opens `path` (relative to the open event) or runs an `action`.
 */
export type MenuEntry = {
  id: string;
  labelKey: string;
  icon?: string;
  /** Relative to `/e/{slug}`; '' is the event home. */
  path?: string;
  action?: MenuAction;
};
