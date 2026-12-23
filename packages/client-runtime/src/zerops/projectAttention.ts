/**
 * How a project's counts of changes are said, and whether a project is the viewer's.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module projectAttention
 */

import { oneOrMany } from "@t3tools/shared/listWords";

import { carriedWords } from "./carriedWords.ts";

/**
 * How many changes are merged and not live — the one way it is said, on the stop's verdict, the
 * projects page, the project page and the left menu's next step — with `+` where it is only how
 * many at least, as the release's summary says it.
 */
export function changesNotLive(count: number, atLeast: boolean, changeCount?: number): string {
  return `${changesCountWords(count, atLeast, changeCount)} waiting for production`;
}

/** How many changes: `1 change`, `12 changes`, `10000+ changes` where HQ stopped counting. */
export function changesCountWords(count: number, atLeast: boolean, changeCount?: number): string {
  if (changeCount === 0) {
    const commits = carriedWords(0, { count, atLeast });
    if (commits !== null) return commits;
  }
  if (changeCount !== undefined) {
    const changes = `${changeCount} ${oneOrMany(changeCount, "change", "changes")}`;
    const commits = `${count}${atLeast ? "+" : ""} ${count === 1 && !atLeast ? "commit" : "commits"}`;
    return `${changes} · ${commits}`;
  }
  return count === 1 && !atLeast ? "1 change" : `${String(count)}${atLeast ? "+" : ""} changes`;
}

/** A project's Mate and whether HQ says it belongs to the viewer. */
export interface MateWhose {
  /** HQ names the person looking as its person. */
  readonly mine?: boolean | undefined;
}

/** Whether a project is the person's: they own a Mate in it. The overview's *Mine* is this. */
export function viewerOwnsMate(mates: ReadonlyArray<MateWhose>): boolean {
  return mates.some((mate) => mate.mine === true);
}
