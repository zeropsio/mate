/**
 * What a client activity report tells its Mate's server: whether the tab is shown and focused, the
 * scopes it holds, and when the person last interacted. A report whose word its socket already
 * heard tells nothing new, so it is not sent again: an arrival and a flush landing together are one.
 */
export function activityWord(report: {
  readonly visible: boolean;
  readonly focused: boolean;
  readonly scopes: ReadonlyArray<unknown>;
  readonly idleMs: number;
  readonly observedAtMs: number;
}): string {
  return JSON.stringify([
    report.visible,
    report.focused,
    report.scopes,
    report.observedAtMs - report.idleMs,
  ]);
}
