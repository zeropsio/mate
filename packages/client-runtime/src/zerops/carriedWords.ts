/**
 * What a release carries, and how every surface says it.
 *
 * @module carriedWords
 */

import { countWords } from "@t3tools/shared/listWords";

/** The commits of a release that carries no change, as pushed to `main` outside any. */
export interface ReleaseCommits {
  readonly count: number;
  /** HQ stopped counting there. */
  readonly atLeast: boolean;
}

/** What a release carries: its changes, or its commits where it carries no change. */
export interface ReleaseCarried {
  /** How many changes (HQ's `summary.changeCount`). */
  readonly count: number;
  readonly commits?: ReleaseCommits;
}

/**
 * What a release carries: its changes ("2 changes"), or its commits ("1 commit") where it carries
 * no change. `null` where HQ counted neither, so no surface says "0 changes".
 */
export function carriedWords(count: number, commits: ReleaseCommits | undefined): string | null {
  if (count > 0) return countWords(count, "change");
  if (commits === undefined || commits.count === 0) return null;
  return commits.atLeast
    ? `${String(commits.count)}+ commits`
    : countWords(commits.count, "commit");
}
