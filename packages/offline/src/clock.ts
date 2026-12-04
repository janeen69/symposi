/** Time comes from here so tests control it. Only the device clock is ever used, never server timestamps. */
export interface Clock {
  now(): number;
}
export const systemClock: Clock = { now: () => Date.now() };
