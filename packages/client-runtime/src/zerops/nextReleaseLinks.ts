/**
 * The next release, as a person knows it: everything merged and not live, against what is live.
 * One verdict (`nextReleaseStanding`) from HQ's Work on the application, which the Mate's links,
 * the project page's rows and a merged change's card read; where it runs is the data layer's
 * (`nextReleaseLinksOf`).
 */
import type { HqRun } from "@t3tools/shared/hqChanges";
import { changeWorkKey, type HqWork } from "@t3tools/shared/hqWork";

import { mateMainSites, type ChangeSites } from "./changeSites.ts";
import { mainPreviewFailure, type MainPreviewFailure } from "./mainPreview.ts";

/**
 * The next release against Live: nothing live yet (`first`), nothing merged since the live version
 * (`same`), or the merged changes it holds beyond it (`ahead`), counted where HQ says what the next
 * release carries.
 */
export type NextReleaseStanding =
  | { readonly kind: "first" }
  | { readonly kind: "same"; readonly live: string }
  | { readonly kind: "ahead"; readonly live: string; readonly count: number | undefined };

/** The parts of HQ's Work answer the verdict reads. */
export type NextReleaseWork = Pick<HqWork, "live"> & {
  readonly release: Pick<HqWork["release"], "carries">;
};

/** Where the next release stands against Live; none while HQ's Work is unread. */
export function nextReleaseStanding(
  work: NextReleaseWork | undefined,
): NextReleaseStanding | undefined {
  if (work === undefined) return undefined;
  if (work.live === null) return { kind: "first" };
  const live = { live: work.live.tag };
  const carries = work.release.carries;
  if (carries !== null && carries.length === 0) return { kind: "same", ...live };
  return { kind: "ahead", ...live, count: carries?.length };
}

/**
 * How many other merged changes go out with this one in the next release, as HQ's Work counts what
 * it carries; none where HQ does not say.
 */
export function nextReleaseOthers(
  carries: ReadonlyArray<string> | null | undefined,
  number: number,
): number | undefined {
  if (carries == null) return undefined;
  const key = changeWorkKey(number);
  return carries.filter((carried) => carried !== key).length;
}

/** A Mate's part of the next release, in a project with no Stage: its main's previews. */
export interface MateNextRelease {
  /** Its tiles (`mateMainSites`); none where no part has an address or is on its way to one. */
  readonly sites: ChangeSites | undefined;
  /** The parts whose main's preview did not build (`mainPreviewFailure`). */
  readonly failure: MainPreviewFailure | undefined;
  /**
   * Its runs report names a main's preview, with or without a public address (zcp reports a main
   * run without one when its service has none, as R3's and R9's did on 2026-12-12): merged work
   * runs there, so the project has a next release to try even where no tile opens it.
   */
  readonly runs: boolean;
}

/** A Mate's part of the next release from its runs report, judged against main's heads. */
export function mateNextRelease(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: { readonly groupId: string; readonly mateProjectId: string },
): MateNextRelease {
  return {
    sites: mateMainSites(runs, mainHeads, place),
    failure: mainPreviewFailure(runs),
    runs: runs?.some(({ slot }) => slot === "main") === true,
  };
}
