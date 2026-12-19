/**
 * A wait a person watches (the pattern "a call to Zerops", who waits: a person at a screen): past
 * {@link SLOW_AFTER_MS} it says it is slow, long before a bound names the failure, so no press waits
 * in silence. A blip says nothing.
 */
export const SLOW_AFTER_MS = 1_000;

/** What a wait says once it is slow. */
export const STILL_WAITING = "Slow to answer. Still waiting…";
